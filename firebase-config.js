/*
  ===== Firebase সেটিং =====
  Firebase Console → Project settings → General → Your apps → Web app (</>) → "SDK setup and configuration" → Config
  সেখান থেকে নিচের ঘরগুলোতে আপনার মান বসান। (README.md দেখুন)
*/
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyADej-_ClbXDCtMlfpTmQT8S9nGBibLEZo",
  authDomain: "voter-list-search.firebaseapp.com",
  projectId: "voter-list-search",
  storageBucket: "voter-list-search.firebasestorage.app",
  messagingSenderId: "437889912312",
  appId: "1:437889912312:web:e7931cd1e6e848ec7cda0d"
};

/*
  ইউজার আইডিতে "@" না থাকলে (যেমন মোবাইল নম্বর 01712345678) এই ডোমেইন জুড়ে Firebase-এ লগইন ইমেইল বানানো হয়:
  01712345678@voterlist.app  — এটা শুধু লগইনের জন্য, কোনো ইমেইল যায় না।
*/
window.LOGIN_DOMAIN = "voterlist.app";

/* অ্যাপের উপরে যে নাম দেখাবে */
window.APP_TITLE = "ভোটার তালিকা অনুসন্ধান";
