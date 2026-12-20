
import { DecodedIdToken, getAuth } from "firebase-admin/auth";
import { User } from "./models/tables/user/user";
import * as path from 'path';
import { sendMail } from "./utils/mailer";


const firebase = require("firebase-admin");
const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
    ? path.resolve(process.cwd(), process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
    : path.resolve(__dirname, "../firebase-service-account.json");
const serviceAccount = require(serviceAccountPath);
export const port = 8001;

// Set the Firebase project ID as an environment variable
process.env.FIREBASE_PROJECT_ID = serviceAccount.project_id;


let firebaseApp;
try {
    firebaseApp = firebase.app('default');
} catch (error) {
    firebaseApp = firebase.initializeApp({
        credential: firebase.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id
    }, 'default');
}
const firebaseAuth = getAuth(firebaseApp);

export {firebase};

export function verifyFirebaseUser(idToken:string,uid:string){
    //console.log("verifying id token",idToken)
    //console.log("verifying uid",uid);
    return new Promise<DecodedIdToken>((resolve,reject)=>{
        firebaseAuth.verifyIdToken(idToken,true).then((decodedToken) => {
            //console.log("decoded token uid",decodedToken.uid);
            if (uid == decodedToken.uid){
                
                resolve(decodedToken);
            }
            else{
                console.log("token was rejected")
                reject("Server recieved an incorrect uid");
            }
        })
        .catch((error) => {
            console.log("incorrect ID token",error);
            reject(error);
        });
        
    })
}

export function createAuthUser(user: User, password: string) {
  return new Promise<void>((resolve, reject) => {
    firebaseAuth
      .createUser({
        email: user.email,
        emailVerified: false,
        password: password,
        displayName: user.nickname,
        disabled: false,
      })
      .then((authUser) => {
        user.uid = authUser.uid;
        resolve();
      })
      .catch((error) => {
        console.log("Error creating new user:", error);
        reject(error);
      });
  });
}

export function sendPasswordResetEmail(email: string) {
  return new Promise<void>((resolve, reject) => {
    firebaseAuth
      .generatePasswordResetLink(email)
      .then(async (link) => {
        try {
          await sendMail({
            to: email,
            subject: "Reset your Brilliant Labs password",
            text: [
              "We received a request to reset your Brilliant Labs password.",
              "",
              `Reset your password: ${link}`,
              "",
              "If you did not request this change, you can safely ignore this email."
            ].join("\n"),
            html: `
              <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
                <h2 style="margin: 0 0 16px;">Reset your Brilliant Labs password</h2>
                <p style="margin: 0 0 16px;">We received a request to reset your password.</p>
                <p style="margin: 0 0 24px;">
                  <a
                    href="${link}"
                    style="display: inline-block; padding: 12px 20px; border-radius: 10px; background: #7c4dff; color: #ffffff; text-decoration: none; font-weight: 600;"
                  >
                    Reset password
                  </a>
                </p>
                <p style="margin: 0 0 12px;">If the button does not work, open this link:</p>
                <p style="margin: 0 0 16px; word-break: break-all;">
                  <a href="${link}" style="color: #7c4dff;">${link}</a>
                </p>
                <p style="margin: 0; color: #6b7280;">If you did not request this change, you can safely ignore this email.</p>
              </div>
            `
          });
          resolve();
        } catch (mailError) {
          console.log("Error sending password reset email:", mailError);
          reject(mailError);
        }
      })
      .catch((error) => {
        console.log("Error generating password reset link:", error);
        reject(error);
      });
  });
}



