import { execFile as execFileCallback } from 'child_process';
import { detailedDiff } from 'deep-object-diff';
import express from 'express';
import fs from 'fs';
import LZString from 'lz-string';
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import connectDB from '../config/db.js';
import { requireCurator, requireOrganismCurator } from '../middleware/curatorAuth.js';
const __dirname = dirname(fileURLToPath(import.meta.url));
const URI = process.env.MONGODB_URI;

/**
 * Where the record editor's single combined collection lives.
 *
 * This predates AMRnet giving each organism its own database. It used to be
 * reached through a Mongoose model, but nothing in the application calls
 * mongoose.connect() any more — that went when config/db.js was rewritten
 * around the native driver — so every query against it buffered for ten
 * seconds and then failed. These two routes now use the same client as the
 * rest of the server.
 *
 * The database is the one in MONGODB_URI, which is what Mongoose would have
 * used; `test` is Mongoose's own fallback when the URI names none.
 */
const COMBINED_COLLECTION = 'combinedmodels';

/**
 * The combined collection, or null when it does not exist.
 *
 * The distinction matters more than it looks. An absent collection and an
 * empty one are indistinguishable to find(), and checkForChanges treats an
 * empty result as "every record was deleted" — which would rewrite the
 * snapshot in previousDatabases.txt with nothing and log thousands of
 * deletions that never happened. So the routes below ask first, and refuse
 * rather than guess.
 *
 * @returns {Promise<import('mongodb').Collection|null>} The collection, or null.
 */
async function combinedCollection() {
  const client = await connectDB();
  const db = client.db();
  const existing = await db.listCollections({ name: COMBINED_COLLECTION }).toArray();
  return existing.length > 0 ? db.collection(COMBINED_COLLECTION) : null;
}

/** What both routes say when the collection is not there. */
const MISSING_COLLECTION = {
  Status:
    `The '${COMBINED_COLLECTION}' collection does not exist in this database. ` +
    'The record editor reads a single combined collection, which predates each organism having its own. ' +
    'Nothing has been changed.',
};

const execFile = promisify(execFileCallback);
const router = express.Router();

// Upload data from admin page to MongoDB.
// This drops the combined collection and rewrites it from the request body, so
// it is gated on a curator session rather than reachable by anyone who knows
// the URL.
router.post('/upload/admin', requireCurator, async (req, res) => {
  const path = './assets/database/lastClean.txt';

  if (req.body.current === 1) {
    fs.writeFileSync(path, JSON.stringify({ data: [] }));
  }

  const text = fs.readFileSync(path, 'utf-8');
  const aux = JSON.parse(text);

  const decompressed = LZString.decompress(req.body.data);
  const object = JSON.parse(decompressed)[0];
  const array = Object.values(object);
  aux.data = [...aux.data, ...array];
  fs.writeFileSync(path, JSON.stringify(aux));

  if (req.body.current !== req.body.parts) {
    return res.json('');
  }

  // Mongoose 8 removed callback APIs, so the previous countDocuments(cb) /
  // insertMany(cb) here threw before it ever reached the database — after
  // this handler had already appended the upload to lastClean.txt. The upload
  // looked like it had been accepted and went nowhere.
  try {
    const collection = await combinedCollection();
    if (collection === null) {
      return res.status(409).json(MISSING_COLLECTION);
    }
    if (aux.data.length === 0) {
      return res.status(409).json({ Status: 'Nothing to upload: the assembled payload is empty.' });
    }
    await collection.deleteMany({});
    await collection.insertMany(aux.data);
    return res.json({ Status: 'Uploaded' });
  } catch (error) {
    console.error('upload/admin failed:', error.message);
    return res.status(500).json({ Status: `Error! ${error.message}` });
  }
});

// Check if there were any changes made directly in the MongoDB and update current data from the admin page
router.get('/checkForChanges', requireCurator, async (req, res) => {
  const combined = await combinedCollection();
  if (combined === null) {
    return res.status(409).json(MISSING_COLLECTION);
  }

  const response = (await combined.find({}).toArray()).map(({ _id, __v, ...rest }) => rest);

  // Refuse rather than diff against nothing. An empty live collection would
  // otherwise read as "every record was deleted": the snapshot below holds
  // thousands of records, and the else branch would log all of them as
  // deletions and then overwrite the snapshot with an empty object.
  if (response.length === 0) {
    return res.status(409).json({
      Status: `The '${COMBINED_COLLECTION}' collection is empty. Nothing has been changed.`,
    });
  }

  const path = './assets/database/previousDatabases.txt';
  const text = fs.readFileSync(path, 'utf-8');
  const aux = JSON.parse(text);
  const collection = aux[aux.length - 1].data;

  const data = {};
  for (const i in response) {
    data[response[i].NAME.toString()] = response[i];
  }

  if (collection.length === 0) {
    aux[aux.length - 1].data = data;
    fs.writeFileSync(path, JSON.stringify(aux));
    console.log('New data');
    res.json({ Status: 'New Data' });
  } else {
    const difference = detailedDiff(collection, data);
    Object.keys(difference.updated).forEach(element => {
      for (const key in difference.updated[element]) {
        difference.updated[element][key] = {
          new: difference.updated[element][key],
          old: collection[element][key],
        };
      }
    });
    Object.keys(difference.deleted).forEach(element => {
      difference.deleted[element] = collection[element];
    });

    if (Object.keys(difference).filter(x => Object.keys(difference[x]).length > 0).length > 0) {
      const currentDate = new Date();
      aux.splice(0, 0, {
        updatedAt: currentDate.toISOString(),
        changes: difference,
      });
      aux[aux.length - 1].data = data;
      aux[aux.length - 1].updatedAt = currentDate.toISOString();
      fs.writeFileSync(path, JSON.stringify(aux));
      console.log('Changes: true');
      res.json({ Status: 'Changes' });
    } else {
      console.log('Changes: false');
      res.json({ Status: 'No Changes' });
    }
  }
});

// Get last date that the MongoDB was updated
router.get('/lastUpdated', requireCurator, (req, res) => {
  const path = './assets/database/previousDatabases.txt';

  const text = fs.readFileSync(path, 'utf-8');
  const aux = JSON.parse(text);
  return res.json(aux[0].updatedAt);
});

// Delete specific change from the admin page
router.post('/deleteChange', requireCurator, (req, res) => {
  const path = './assets/database/previousDatabases.txt';
  const id = req.body.id;

  const text = fs.readFileSync(path, 'utf-8');
  let aux = JSON.parse(text);
  aux.splice(id, 1);
  fs.writeFileSync(path, JSON.stringify(aux));
  return res.json(aux);
});

// Import raw json data into mongoDB
const importRouteConfig = {
  styphi: path.join(__dirname, '../assets/webscrap/clean/styphi'),
  kpneumo: path.join(__dirname, '../assets/webscrap/clean/kpneumo'),
  ngono: path.join(__dirname, '../assets/webscrap/clean/ngono'),
  ecoli: path.join(__dirname, '../assets/webscrap/clean/ecoli'),
  decoli: path.join(__dirname, '../assets/webscrap/clean/decoli'),
  shige: path.join(__dirname, '../assets/webscrap/clean/shige'),
  senterica: path.join(__dirname, '../assets/webscrap/clean/senterica'),
  sentericaints: path.join(__dirname, '../assets/webscrap/clean/sentericaints'),
  saureus:       path.join(__dirname, '../assets/webscrap/clean/saureus'),
  strepneumo:    path.join(__dirname, '../assets/webscrap/clean/strepneumo'),
};

const importOrganismJsonFiles = async (organism, folderPath) => {
  const jsonFiles = fs.readdirSync(folderPath).filter(file => file.endsWith('.json'));

  const importPromises = jsonFiles.map(jsonFile => {
    const collectionName = jsonFile.replace('.json', '');
    const args = [
      '--uri',
      `${URI}${organism}`,
      '--collection',
      collectionName,
      '--upsert',
      '--upsertFields',
      'name,Genome Name,NAME',
      '--file',
      path.join(folderPath, jsonFile),
      '--jsonArray',
    ];

    console.log(`jsonFile: ${jsonFile}`);
    return execFile('mongoimport', args);
  });

  await Promise.all(importPromises);
};

Object.entries(importRouteConfig).forEach(([organism, folderPath]) => {
  // Scoped to the curator responsible for this organism, not to any signed-in
  // curator: these routes rewrite one organism's collections, and the roster
  // assigns each dataset to a named person.
  router.get(`/import/${organism}`, requireOrganismCurator(organism), async (req, res) => {
    try {
      await importOrganismJsonFiles(organism, folderPath);
      console.log('All data imported successfully');
      return res.status(200).send('All data imported successfully');
    } catch (error) {
      console.error(`Error importing data for ${organism}:`, error);
      return res.status(500).send('Internal Server Error');
    }
  });
});

export default router;
