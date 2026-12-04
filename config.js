/* config.js — put your own keys here. The store and admin folders each have a copy:
   keep both copies the same (admin also uses storeUrl and the photo settings). */
window.APP_CONFIG = {
  storeName: "FairyTale",

  // Firebase console > Project settings > General > Your apps > Web app > SDK setup and configuration (Config)
  firebase: {
    apiKey: "AIzaSyAcwHo1g9-94c0BcVcPArNLvv_PU7t39Gw",
    authDomain: "my-boutique-ca24c.firebaseapp.com",
    projectId: "my-boutique-ca24c",
    storageBucket: "my-boutique-ca24c.firebasestorage.app",
    messagingSenderId: "1034233371279",
    appId: "1:1034233371279:web:930e5d132b3cc4b4a5aefa"
  },

  // Where product photos and videos are kept: "cloudinary" (free, no card) or "firebase" (needs the Blaze plan)
  mediaProvider: "cloudinary",
  cloudinary: {
    cloudName: "w6h8lztz",
    uploadPreset: "epm0wffi",
    folder: "boutique"
  },

  // Optional: Google Analytics 4 measurement ID, like "G-ABC123XYZ". Leave empty if you do not use it.
  googleAnalyticsId: "",

  // Your store's web address. The admin "View store" button opens it.
  storeUrl: "https://YOUR-GITHUB-NAME.github.io/boutique-store/"
};
