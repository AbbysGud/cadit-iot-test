const path = require('path');
const YAML = require('yamljs');
const swaggerUi = require('swagger-ui-express');

const app = require('../app'); // import express app
const { errorHandler } = require('./middleware/error');

// load openapi.yaml from project root:
// src/api/server.js -> ../../openapi.yaml
const swaggerDocument = YAML.load(path.join(__dirname, '../../openapi.yaml'));

// serve Swagger UI
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// (opsional) serve raw JSON spec jika ingin pakai Redoc/otomasi
app.get('/openapi.json', (_req, res) => res.json(swaggerDocument));

// error handler harus PALING TERAKHIR
app.use(errorHandler);

// start only when run directly
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`API listening on :${port}`);
    console.log(`Docs: http://localhost:${port}/docs`);
  });
}

module.exports = app;