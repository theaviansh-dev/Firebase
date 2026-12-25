# Tasks — Firebase & Alpine.js Productivity App

A minimalist, black-and-grey To-Do web application built with **HTML**, **Tailwind CSS v4 (CDN)**, **Alpine.js 3.15.0 (CDN)**, and **Firebase 12.14.0 (Modular CDN SDK)** — with zero build tools or server configuration required.

## Features

- **Human Verification**: Preserved Google reCAPTCHA verification (`js/initRecaptcha.js`) with 24-hour persistence.
- **Firebase Authentication**: Google Sign-In, Email/Password registration & login, and persistent auth state.
- **Cloud Firestore Integration**: Real-time `onSnapshot` sync under `users/{uid}/tasks/{taskId}` with offline persistence (`persistentLocalCache`).
- **Task Management**: Create, edit, delete (with confirmation), complete/uncomplete, priority (`low`, `medium`, `high`), categories (`Personal`, `Work`, `Study`, `Shopping`, `Health`, `Other`), due dates, search, and sorting.
- **Dashboard & Analytics**: Live stats (Total, Completed, Pending, Overdue, Today) and animated completion progress bar.
- **Black & Grey Design System**: Deep black (`#090909`), near-black (`#0D0D0D`), charcoal cards (`#151515`), subtle borders (`#292929`), and soft white typography (`#F5F5F5`).
- **PWA & Offline Support**: Manifest, Service Worker (`sw.js` + `js/sw-version.json`), and offline indicator.

## Running Locally

Since there is no build step, you can serve the directory directly with `bun` (or any static file server):

```bash
bunx serve .
```

## Firebase Console Setup

1. **Authentication**: Enable **Google** and **Email/Password** providers in Firebase Console -> Authentication -> Sign-in method.
2. **Firestore Database**: Create a Firestore database in production mode.
3. **Security Rules & Indexes**: Deploy `firestore.rules` and `firestore.indexes.json` using the Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```

## Search Limitation Note

Firestore does not natively support arbitrary substring full-text search. Search filtering is performed client-side over the authenticated user's synced tasks collection.
