.. _label-deployment:

Deployment Guide
================

.. container:: justify-text

    This guide covers deployment strategies for AMRnet, including local development,
    staging environments, and production deployment on various platforms.

Environment Setup
-----------------

.. container:: justify-text

    AMRnet supports multiple deployment environments with different configurations:

Development Environment
~~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    For local development with hot reloading and debugging:

    .. code-block:: bash

        # Clone and setup
        git clone https://github.com/amrnet/amrnet.git
        cd amrnet

        # Install dependencies
        npm install
        cd client && npm install && cd ..

        # Environment configuration
        cp .env.example .env

    **Environment Variables (.env):**

    .. code-block:: bash

        NODE_ENV=development
        PORT=8080

        # Database
        MONGODB_URI=mongodb://localhost:27017/amrnet

        # Admin dashboard: signing key for curator sessions.
        # At least 32 characters. Generate with: openssl rand -base64 48
        # Unset means nobody can sign in and every admin endpoint answers 503.
        AMRNET_JWT_SECRET=

        # Development settings
        # The client calls the API at a relative ``/api`` path, so no API URL is
        # configured here. In development the CRA dev server proxies ``/api`` to
        # the Express port via the ``proxy`` field in ``client/package.json``;
        # in production the client is served from the same origin as the API.
        ENABLE_DEBUG_LOGS=true

    See ``.env.example`` for the full list, including ``AMRNET_ADMIN_KEY``.

    **Start Development Servers:**

    .. code-block:: bash

        # Start both backend and frontend
        npm run start:dev

        # Or individually:
        npm run start:backend  # Backend only (port 8080)
        npm run client         # Frontend only (port 3000)

Staging Environment
~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    For testing production builds locally:

    .. code-block:: bash

        # Build production bundle
        npm run build

        # Start production server
        NODE_ENV=production npm start

Curator Accounts for the Admin Dashboard
----------------------------------------

.. container:: justify-text

    The admin dashboard at ``/#/admin`` lets database curators review changes and
    replace the combined collection, so it is behind a sign-in. Both halves are
    required: ``AMRNET_JWT_SECRET`` in the server environment, and at least one
    curator account in MongoDB. With either missing, nobody can sign in — the
    dashboard fails closed rather than running unprotected.

    There is no self-service registration. Accounts are created on the server
    with ``scripts/seed-curator.js``, which stores a bcrypt hash in
    ``amrnet_admin.curators``:

    .. code-block:: bash

        # create an account with a generated password, printed once
        node scripts/seed-curator.js add --username jbloggs --name "J Bloggs" \
          --organisms kpneumo --generate

        # create or change one, typing the password at a prompt
        node scripts/seed-curator.js add --username jbloggs --name "J Bloggs" \
          --organisms kpneumo

        # who has access, what they curate, and when they last signed in
        node scripts/seed-curator.js list

        # revoke access without losing the record
        node scripts/seed-curator.js deactivate --username jbloggs

    Re-running ``add`` for an existing username replaces that curator's
    password, which is how a forgotten or leaked one is reset. Re-running it
    without ``--organisms`` keeps the remit they already had.

Who curates what
~~~~~~~~~~~~~~~~

.. container:: justify-text

    Each curator is responsible for named organisms, and the per-organism admin
    endpoints enforce it: the person who curates *N. gonorrhoeae* cannot
    re-import *K. pneumoniae* by calling its endpoint directly. An ``admin``
    covers every organism, so Louise can step in for any dataset without being
    named against each one.

    Organism keys: ``styphi``, ``kpneumo``, ``ngono``, ``ecoli``, ``decoli``,
    ``shige``, ``senterica``, ``sentericaints``, ``saureus``, ``strepneumo``.

    .. code-block:: bash

        node scripts/seed-curator.js add --username ncouto   --name "Natacha Couto" \
          --organisms saureus,strepneumo --generate

        node scripts/seed-curator.js add --username efnyarko --name "Ebenn Foster-Nyarko" \
          --organisms shige,ecoli,decoli --generate

        node scripts/seed-curator.js add --username zdyson   --name "Zoe Dyson" \
          --organisms styphi,senterica,sentericaints --generate

        node scripts/seed-curator.js add --username kholt    --name "Kat Holt" \
          --organisms kpneumo --generate

        node scripts/seed-curator.js add --username mmaranga --name "Mary Maranga" \
          --organisms ngono --generate

        node scripts/seed-curator.js add --username lcerdeira --name "Louise Cerdeira" \
          --role admin --generate

    Each ``--generate`` prints a password once; send it to that curator over a
    channel you trust. An account created before remits existed has none, so it
    cannot act on any organism until it is re-added with ``--organisms``.

    Sessions last eight hours and are held in the browser tab, so closing the
    tab signs the curator out. Changing ``AMRNET_JWT_SECRET`` signs everyone out
    immediately.

Production Deployment
---------------------

EC2 Deployment
~~~~~~~~~~~~~~

.. container:: justify-text

    AMRnet production and development both run on AWS EC2 instances. The
    application is served by Express from ``/opt/amrnet``, which also serves
    the compiled React bundle, so there is no separate web tier to deploy.

    **1. Host Layout:**

    - Application root: ``/opt/amrnet``
    - Credentials: ``/opt/amrnet/.credentials``, ``chmod 600`` (see
      *Environment Security* below)
    - Client bundle: ``/opt/amrnet/client/build``, served by ``server.js``
      together with the SPA fallback, so every client route is answered from
      ``client/build/index.html``

    **2. Building the Client on the Host:**

    .. code-block:: bash

        cd /opt/amrnet
        NODE_OPTIONS=--max-old-space-size=3072 npm --prefix client run build

    .. container:: justify-text

        The heap bump is not optional on a small instance: the default limit
        leaves the CRA build to be killed partway through, which empties
        ``client/build`` and makes every route fail with ``ENOENT`` on
        ``index.html`` rather than with a build error.

    **3. Environment Configuration:**

    .. code-block:: bash

        # /opt/amrnet/.env — production
        NODE_ENV=production
        MONGODB_URI=mongodb://amrnet_user:password@127.0.0.1:27017/amrnet?authSource=admin
        AMRNET_JWT_SECRET=<32+ characters; shorter or unset fails the admin API closed>

        # PORT is the port nginx proxies to; server.js falls back to 3000 when unset
        PORT=3000

        # Number of proxies in front of the app. Unset means one, which is
        # right when nginx on this host is the only hop. Set it only if
        # something else sits in front, and set it to the true count: see below.
        # TRUST_PROXY_HOPS=1

    .. container:: justify-text

        ``TRUST_PROXY_HOPS`` tells Express how far to trust
        ``X-Forwarded-For``, and it must match the deployment exactly. Express
        counts hops from the right of that header, and nginx appends the
        address it saw to whatever the client sent, so with one trusted hop a
        forged ``X-Forwarded-For`` lands to the left and is ignored. Every hop
        beyond the real number moves Express one position further left, into
        part of the header the client controls — and a client that can choose
        its own ``req.ip`` can choose its own rate-limit bucket. Too low a
        number is the milder mistake: rate limiting then treats unrelated
        clients as one.

    .. container:: justify-text

        On ``amrnet.org`` today the right value is one, and not for the
        obvious reason. Production serves two chains through the same nginx,
        and they are not the same depth:

    .. list-table:: Production X-Forwarded-For chains
       :header-rows: 1
       :widths: 28 44 28

       * - Hostname
         - In front of nginx
         - Appending hops
       * - ``www.amrnet.org``
         - CloudFront
         - 2
       * - ``api.amrnet.org``
         - nothing; resolves to the instance
         - 1

    .. container:: justify-text

        ``amrnet.org`` itself is a registrar redirect to ``www``. One process
        serves both hostnames, so no single value is right for both — and the
        two mistakes are not symmetrical. Two keys CloudFront traffic
        correctly, because CloudFront appends the viewer's address to the
        right of anything the client sent, leaving a forgery to the left where
        it is ignored. But on ``api.amrnet.org`` only nginx appends, so two
        reaches past the real address into bytes the client chose: anyone
        could then pick their own rate-limit bucket. Leaving it unset is safe
        on both paths — direct traffic keys on the true client, and CloudFront
        traffic keys on the edge address, so visitors sharing a point of
        presence share a bucket.

    .. container:: justify-text

        Making two correct means making every request arrive through exactly
        one appending proxy. Either put ``api.amrnet.org`` behind CloudFront
        as well and restrict the instance's security group to the
        ``com.amazonaws.global.cloudfront.origin-facing`` managed prefix list,
        or leave the count at one and let nginx resolve the client itself
        (``set_real_ip_from`` with CloudFront's published ranges,
        ``real_ip_recursive on``, and ``proxy_set_header X-Forwarded-For
        $realip_remote_addr``). Note that the instance currently answers on
        its public address directly, which is how the scanner traffic for
        ``/boaform/...`` and ``/.env`` in the nginx access log arrives.

    **4. Release Steps:**

    .. container:: justify-text

        The scripts that drive a release live in ``deploy/``, which is
        gitignored and is not distributed with the repository. Heroku is no
        longer used: there is no Procfile, no buildpack pin and no
        ``heroku-postbuild`` hook, and the ``heroku`` git remote has been
        removed. Push only to ``origin``.

MongoDB on EC2 Configuration
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    AMRnet production runs MongoDB locally on the application EC2 instance
    (bound to ``127.0.0.1`` — no public listener). This keeps the data plane
    off the public internet and avoids the cost and IP-allowlist maintenance
    of a managed Atlas cluster.

    **1. Host Setup:**

    - Install MongoDB 6.0+ on the EC2 instance
    - Keep ``bindIp: 127.0.0.1`` in ``/etc/mongod.conf``
    - Enable authentication and create a read/write user for AMRnet
    - Store the URI in ``/opt/amrnet/.credentials`` with ``chmod 600``

    **2. Connection Configuration:**

    .. code-block:: bash

        # Production .env (EC2) — loopback only
        MONGODB_URI=mongodb://amrnet_user:password@127.0.0.1:27017/amrnet?authSource=admin

    **3. Developer access (laptops, MongoDB Compass):**

    .. code-block:: bash

        # Leave this running; closing it closes the tunnel.
        scripts/mongo-tunnel.sh ec2-user@my-host.compute.amazonaws.com

    .. container:: justify-text

        Both servers are bound to loopback on the host, so the tunnel is the
        only way in. It forwards ``localhost:28017`` to production and
        ``localhost:28018`` to the development server. Neither is 27017: a
        laptop usually has its own MongoDB there, and a tunnel that quietly
        loses to it is worse than one that refuses to start.

    **4. Development data on the same host:**

    .. container:: justify-text

        Development data lives in a *second* mongod on the same instance —
        its own data directory, its own port, and a capped WiredTiger cache
        so loading it cannot evict production's working set from memory.
        ``scripts/mongo-dev-setup.sh`` creates it, and touches nothing
        belonging to the production server.

        A second server is used rather than prefixed databases inside the
        production one because the application reads its collection names
        from ``shared/organismCollections.js``, which carries no prefix: a
        second server needs no code change, only a different ``MONGODB_URI``.

    .. code-block:: bash

        # On the EC2 instance, not from a laptop — it needs sudo.
        sudo bash scripts/mongo-dev-setup.sh

    .. code-block:: bash

        # From a laptop, once the tunnel is up: load catalogued collections.
        # No prefix: the development server uses production's own database
        # names, which is what lets the application read it unchanged. The
        # script refuses any server that carries a release history.
        node --env-file=.env scripts/load-dev.js \
          --uri mongodb://127.0.0.1:28018 --dry

    **5. Production Optimizations:**

    .. code-block:: javascript

        // config/db.js - Production MongoDB settings
        const mongoOptions = {
          useNewUrlParser: true,
          useUnifiedTopology: true,
          maxPoolSize: 10,
          minPoolSize: 5,
          maxIdleTimeMS: 30000,
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
          bufferMaxEntries: 0,
          bufferCommands: false,
        };

Docker Deployment
~~~~~~~~~~~~~~~~~

.. container:: justify-text

    For containerized deployment:

    **Dockerfile:**

    .. code-block:: dockerfile

        # Multi-stage build for optimized production image
        FROM node:18-alpine AS builder

        WORKDIR /app
        COPY package*.json ./
        RUN npm ci --only=production

        # Build client
        COPY client/package*.json ./client/
        WORKDIR /app/client
        RUN npm ci --only=production
        COPY client/ .
        RUN npm run build

        # Production stage
        FROM node:18-alpine AS production

        WORKDIR /app
        COPY --from=builder /app/node_modules ./node_modules
        COPY --from=builder /app/client/build ./client/build
        COPY . .

        EXPOSE 8080
        CMD ["node", "server.js"]

    **docker-compose.yml:**

    .. code-block:: yaml

        version: '3.8'
        services:
          amrnet:
            build: .
            ports:
              - "8080:8080"
            environment:
              - NODE_ENV=production
              - MONGODB_URI=mongodb://mongo:27017/amrnet
            depends_on:
              - mongo

          mongo:
            image: mongo:6
            ports:
              - "27017:27017"
            volumes:
              - mongo_data:/data/db

        volumes:
          mongo_data:

    **Deployment Commands:**

    .. code-block:: bash

        # Build and start containers
        docker-compose up -d

        # View logs
        docker-compose logs -f amrnet

AWS Deployment
~~~~~~~~~~~~~~

.. container:: justify-text

    For AWS deployment using Elastic Beanstalk:

    **1. EB CLI Setup:**

    .. code-block:: bash

        # Install EB CLI
        pip install awsebcli

        # Initialize EB application
        eb init amrnet

        # Create environment
        eb create amrnet-production

    **2. Configuration Files:**

    **.ebextensions/01_node_command.config:**

    .. code-block:: yaml

        option_settings:
          aws:elasticbeanstalk:container:nodejs:
            NodeCommand: "node server.js"
          aws:elasticbeanstalk:application:environment:
            NODE_ENV: production

    **3. Deploy:**

    .. code-block:: bash

        # Deploy to AWS
        eb deploy

        # Monitor health
        eb health

Performance Optimization
------------------------

.. container:: justify-text

    Production deployment optimizations for better performance:

Build Optimizations
~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **Client Build Configuration:**

    .. code-block:: javascript

        // client/.env.production
        GENERATE_SOURCEMAP=false
        REACT_APP_NODE_ENV=production

        // Build optimizations in package.json
        {
          "scripts": {
            "build": "react-scripts build && npm run compress",
            "compress": "gzip -k build/static/js/*.js && gzip -k build/static/css/*.css"
          }
        }

Server Optimizations
~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **Express.js Production Configuration:**

    .. code-block:: javascript

        // server.js production settings
        const express = require('express');
        const compression = require('compression');
        const helmet = require('helmet');

        const app = express();

        // Security middleware
        app.use(helmet());

        // Compression middleware
        app.use(compression({
          level: 6,
          threshold: 1024,
        }));

        // Static file caching
        app.use(express.static('client/build', {
          maxAge: '1y',
          etag: false
        }));

Database Optimizations
~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **MongoDB Production Indexes:**

    .. code-block:: javascript

        // Database indexes for production
        db.ecoli_data.createIndex({ COUNTRY_ONLY: 1, YEAR: 1 });
        db.kpneumo_data.createIndex({ GENOTYPE: 1, COUNTRY_ONLY: 1 });
        db.styphi_data.createIndex({ GENOTYPE: 1, YEAR: 1, COUNTRY_ONLY: 1 });

Monitoring and Logging
----------------------

.. container:: justify-text

    Production monitoring setup for performance and error tracking:

Application Monitoring
~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **Winston Logging Configuration:**

    .. code-block:: javascript

        // config/logger.js
        const winston = require('winston');

        const logger = winston.createLogger({
          level: process.env.LOG_LEVEL || 'info',
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.errors({ stack: true }),
            winston.format.json()
          ),
          defaultMeta: { service: 'amrnet' },
          transports: [
            new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
            new winston.transports.File({ filename: 'logs/combined.log' }),
          ],
        });

        if (process.env.NODE_ENV !== 'production') {
          logger.add(new winston.transports.Console({
            format: winston.format.simple()
          }));
        }

    **Performance Monitoring Middleware:**

    .. code-block:: javascript

        // middleware/performance.js
        const performanceMiddleware = (req, res, next) => {
          const start = Date.now();

          res.on('finish', () => {
            const duration = Date.now() - start;
            logger.info(`${req.method} ${req.path}`, {
              duration,
              statusCode: res.statusCode,
              ip: req.ip
            });

            // Alert on slow requests
            if (duration > 2000) {
              logger.warn(`Slow request detected: ${req.path} took ${duration}ms`);
            }
          });

          next();
        };

Error Tracking
~~~~~~~~~~~~~~

.. container:: justify-text

    **Sentry Integration:**

    .. code-block:: javascript

        // Error tracking with Sentry
        const Sentry = require('@sentry/node');

        Sentry.init({
          dsn: process.env.SENTRY_DSN,
          environment: process.env.NODE_ENV,
        });

        // Error handler middleware
        app.use(Sentry.Handlers.errorHandler());

Health Checks
~~~~~~~~~~~~~

.. container:: justify-text

    **Application Health Endpoint:**

    .. code-block:: javascript

        // Health check endpoint
        app.get('/health', async (req, res) => {
          try {
            // Check database connection
            await mongoose.connection.db.admin().ping();

            res.status(200).json({
              status: 'healthy',
              timestamp: new Date().toISOString(),
              uptime: process.uptime(),
              memory: process.memoryUsage(),
              database: 'connected'
            });
          } catch (error) {
            res.status(503).json({
              status: 'unhealthy',
              error: error.message
            });
          }
        });

Backup and Recovery
-------------------

.. container:: justify-text

    Data backup strategies for production environments:

Database Backups
~~~~~~~~~~~~~~~~

.. container:: justify-text

    **EC2 Snapshot + mongodump Strategy:**

    - Take AWS EBS snapshots of the MongoDB data volume on a schedule
    - Run periodic ``mongodump`` to an S3 bucket for logical backups
    - Test restoration into a staging instance regularly

    **Manual Backup Scripts:**

    .. code-block:: bash

        #!/bin/bash
        # backup-script.sh

        DATE=$(date +%Y%m%d_%H%M%S)
        BACKUP_DIR="/backups/amrnet_$DATE"

        # Create backup directory
        mkdir -p $BACKUP_DIR

        # Backup each collection
        mongodump --uri="$MONGODB_URI" --out=$BACKUP_DIR

        # Compress backup
        tar -czf "$BACKUP_DIR.tar.gz" -C /backups "amrnet_$DATE"

        # Clean up uncompressed backup
        rm -rf $BACKUP_DIR

        # Upload to cloud storage (optional)
        aws s3 cp "$BACKUP_DIR.tar.gz" s3://amrnet-backups/

Application Backups
~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **Code and Configuration Backup:**

    .. code-block:: bash

        # Git-based backup strategy
        git tag -a "production-$(date +%Y%m%d)" -m "Production backup $(date)"
        git push origin --tags

Security Considerations
-----------------------

.. container:: justify-text

    Security best practices for production deployment:

Environment Security
~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **Secure Environment Variables:**

    .. code-block:: bash

        # Secrets live in a root-owned file on the instance, never in the repo
        sudo install -m 600 -o root -g root /dev/null /opt/amrnet/.credentials
        sudoedit /opt/amrnet/.credentials

        # Rotate credentials by editing that file, then restarting the app.
        # Rotating AMRNET_JWT_SECRET signs every curator out immediately.
        openssl rand -base64 32

    **Network Security:**

    .. code-block:: javascript

        // CORS configuration
        const cors = require('cors');

        app.use(cors({
          origin: process.env.ALLOWED_ORIGINS?.split(',') || 'https://amrnet.org',
          credentials: true,
          optionsSuccessStatus: 200
        }));

Database Security
~~~~~~~~~~~~~~~~~

.. container:: justify-text

    **MongoDB Security:**

    - Enable authentication and authorization
    - Use SSL/TLS for connections
    - Implement IP whitelisting
    - Regular security updates
    - Audit logging for database access

Troubleshooting
---------------

.. container:: justify-text

    Common deployment issues and solutions:

**Build Failures:**

.. code-block:: bash

    # Clear build cache
    rm -rf node_modules package-lock.json
    npm install

    # Frontend build issues
    cd client
    rm -rf node_modules package-lock.json build
    npm install
    npm run build

**Database Connection Issues:**

.. code-block:: bash

    # Test MongoDB connection
    mongosh "your-mongodb-uri"

    # Check network connectivity
    ping cluster.mongodb.net

**Performance Issues:**

.. code-block:: bash

    # Monitor resource usage on the instance
    ssh ec2-user@<host>
    top
    free -h

    # Check logs for errors
    #   via the process manager configured on the host (see deploy/)

**Memory Issues:**

.. code-block:: bash

    # Give the Node process more heap (the CRA build is the usual culprit)
    NODE_OPTIONS=--max-old-space-size=3072 npm --prefix client run build

    # Check memory usage patterns
    free -h
    ps -o pid,rss,command -C node
