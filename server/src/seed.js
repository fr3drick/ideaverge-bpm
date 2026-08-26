import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Organisation from './models/Organisation.js';
import User from './models/User.js';
import { provisionOrganisation } from './services/provisioning.js';

const fresh = process.argv.includes('--fresh');
const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ideavergebpm';
await mongoose.connect(uri);
console.log(`Connected to ${uri}`);

if (fresh) {
  await mongoose.connection.dropDatabase();
  console.log('Dropped existing database (--fresh)');
}

const passwordHash = await bcrypt.hash('Passw0rd!', 10);

async function upsertUser({ name, email, organisation = null, role = null, isPlatformAdmin = false }) {
  await User.findOneAndUpdate(
    { email },
    {
      $setOnInsert: {
        name,
        email,
        passwordHash,
        organisation,
        role,
        isPlatformAdmin,
        active: true,
        mustChangePassword: false,
      },
    },
    { upsert: true }
  );
}

// ---- Platform operator (no organisation, no role — onboards tenants) -------
await upsertUser({ name: 'Preye Dagogo', email: 'platform@ideaverge.test', isPlatformAdmin: true });
console.log('Platform admin: platform@ideaverge.test');

// ---- Demo tenant 1: full staff + starter templates -------------------------
const northwind = await Organisation.findOneAndUpdate(
  { slug: 'northwind' },
  { $setOnInsert: { name: 'Northwind Trading', slug: 'northwind', contactEmail: 'operations@northwind.test' } },
  { upsert: true, returnDocument: 'after' }
);
const northwindRoles = await provisionOrganisation(northwind);
for (const [name, email, role] of [
  ['Sana Adeyemi', 'superadmin@northwind.test', 'Super Admin'],
  ['Olu Bankole', 'owner@northwind.test', 'Owner'],
  ['Ngozi Okafor', 'director@northwind.test', 'Director'],
  ['David Mensah', 'manager@northwind.test', 'Manager'],
  ['Amina Yusuf', 'admin@northwind.test', 'Admin'],
  ['Tunde Balogun', 'employee@northwind.test', 'Employee'],
]) {
  await upsertUser({ name, email, organisation: northwind._id, role: northwindRoles[role]._id });
}
console.log('Organisation: Northwind Trading (northwind) — 6 users @northwind.test');

// ---- Demo tenant 2: proves tenant isolation --------------------------------
const blueharbour = await Organisation.findOneAndUpdate(
  { slug: 'blue-harbour' },
  { $setOnInsert: { name: 'Blue Harbour Logistics', slug: 'blue-harbour', contactEmail: 'operations@blueharbour.test' } },
  { upsert: true, returnDocument: 'after' }
);
const blueharbourRoles = await provisionOrganisation(blueharbour);
for (const [name, email, role] of [
  ['Kemi Adesida', 'superadmin@blueharbour.test', 'Super Admin'],
  ['Chidi Eze', 'manager@blueharbour.test', 'Manager'],
  ['Bola Akande', 'employee@blueharbour.test', 'Employee'],
]) {
  await upsertUser({ name, email, organisation: blueharbour._id, role: blueharbourRoles[role]._id });
}
console.log('Organisation: Blue Harbour Logistics (blue-harbour) — 3 users @blueharbour.test');

console.log('\nAll passwords: Passw0rd!');
console.log('Seed complete. Sign in at http://localhost:4200');
await mongoose.disconnect();
