const admin = require("firebase-admin");
const path = require("path");

async function main() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(
        require("./firebase-service-account.json")
      ),
    });
  }

  const email = "admin@bloodbridge.org";

  const user = await admin.auth().getUserByEmail(email);

  await admin.auth().updateUser(user.uid, {
    emailVerified: true,
  });

  console.log("Admin email verified successfully!");
  console.log("Email:", email);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("ERROR:", err.message);
    process.exit(1);
  });