const assert=require('node:assert/strict');const {PGlite}=require('@electric-sql/pglite');
module.exports=async function assertDatabaseRestore(database,tables){
 const snapshot=new Map();for(const table of tables){assert.match(table,/^[a-z_][a-z0-9_]*$/);snapshot.set(table,(await database.query('select to_jsonb(t) as row from public.'+table+' t order by to_jsonb(t)::text')).rows);}
 const restored=new PGlite({loadDataDir:await database.dumpDataDir()});
 try{for(const table of tables)assert.deepEqual((await restored.query('select to_jsonb(t) as row from public.'+table+' t order by to_jsonb(t)::text')).rows,snapshot.get(table),table);}
 finally{await restored.close();}
 console.log('PASS separate PostgreSQL data-directory restore: '+tables.join(', '));
};
