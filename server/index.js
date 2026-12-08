import app from './app.js';
import { ready } from './store.js';

const PORT = Number(process.env.PORT) || 4000;

ready()
  .then(() => {
    app.listen(PORT, () => {
      console.log('');
      console.log('  Sistema de votación Jiménez Pimentel');
      console.log(`  Servidor:   http://localhost:${PORT}`);
      console.log(`  Panel:      http://localhost:${PORT}/admin`);
      console.log(`  Resultados: http://localhost:${PORT}/resultados`);
      console.log('');
    });
  })
  .catch((error) => {
    console.error('[arranque] No se pudo iniciar el almacén de datos:', error.message);
    console.error('Revisa SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY o el archivo data/election.json.');
    process.exit(1);
  });
