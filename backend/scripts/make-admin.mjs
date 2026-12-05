// Grants the store-owner role (admin + owner custom claims) to an existing account.
// Usage (real project): GOOGLE_APPLICATION_CREDENTIALS=service-account.json node backend/scripts/make-admin.mjs --project <id> owner@yourdomain.com
// The user must sign out and back in (or refresh their ID token) for the new role to apply.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const i = args.indexOf('--project');
const projectId = i >= 0 ? args[i + 1] : 'demo-dates';
const email = args.find((a) => a.includes('@'));
if (!email) { console.error('Usage: node backend/scripts/make-admin.mjs --project <id> <email>'); process.exit(1); }
if (projectId.startsWith('demo-')) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
}
initializeApp({ projectId });
const user = await getAuth().getUserByEmail(email);
await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin: true, owner: true });
await getFirestore().collection('adminUsers').doc(user.uid).set({ email, role: 'owner', createdAt: Date.now() });
console.log(`${email} is now the store owner (admin).`);
process.exit(0);
