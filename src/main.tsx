import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { addMany, db, initDb } from './db';
import { initAccount } from './account';
import { sampleData } from './sample';
import './fonts.css';
import './styles.css';

/** The hosted preview build opens with sample data once, so there's something to look at. */
async function seedPreview() {
  if (import.meta.env.MODE !== 'artifact') return;
  let seeded = false;
  try { seeded = localStorage.getItem('fuel-log-seeded') === '1'; } catch { /* storage blocked */ }
  if (seeded || (await db.fillups.count()) > 0) return;
  await addMany(sampleData());
  try { localStorage.setItem('fuel-log-seeded', '1'); } catch { /* storage blocked */ }
}

initDb()
  .then(seedPreview)
  .then(initAccount)
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
  });
