const fs = require('fs');

const src = 'C:/mynestapis/gestionsigesp/backend/src/migrations/1970000000000-gii-schema.sql';
const dst = 'C:/mynestapis/gestionsigesp/backend/src/gii/gii-ddl.ts';

const sql = fs.readFileSync(src, 'utf8');
if (sql.includes('`')) throw new Error('El SQL contiene backticks: no se puede envolver en template literal');
if (sql.includes('${')) throw new Error('El SQL contiene interpolacion: no se puede envolver en template literal');

const cabecera = `/**
 * DDL del esquema GII.
 *
 * GENERADO desde src/migrations/1970000000000-gii-schema.sql.
 * No editar a mano: cambiar el .sql y regenerar con scripts/gii/generar-ddl.js.
 *
 * Es idempotente y se ejecuta en cada arranque desde GiiSchemaService,
 * igual que los esquemas gpi y gcd.
 */
export const GII_DDL = \`
`;

fs.writeFileSync(dst, cabecera + sql + '\n`;\n', 'utf8');
console.log(`Generado ${dst} (${sql.split('\n').length} lineas)`);
