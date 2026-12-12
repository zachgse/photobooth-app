import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getFirestore } from "firebase-admin/firestore";

const getAdminApp = () =>
  getApps()[0] ?? initializeApp({
    credential: cert({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n")
    }),
    databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DB
  });

export const getAdminDb = () => getFirestore(getAdminApp());
export const getAdminRtdb = () => getDatabase(getAdminApp());
