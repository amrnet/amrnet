import('mongodb').then(async m => {
  const { MongoClient } = m;
  const uri = process.env.MONGODB_URI;
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const col = client.db('ecoli').collection('amrnetdb_ecoli');
    const doc = await col.findOne({'dashboard view': {$regex: /^include$/i}});
    const hasPathovar = 'Pathovar' in doc;
    const hasSerotype = 'Serotype' in doc;
    console.log(`ECOLI has Pathovar: ${hasPathovar}, has Serotype: ${hasSerotype}`);
    if (hasPathovar) console.log('Pathovar sample:', doc.Pathovar);
    if (hasSerotype) console.log('Serotype sample:', doc.Serotype);
  } catch(e) {
    console.error(e.message);
  } finally {
    await client.close();
  }
}).catch(e => console.error(e));
