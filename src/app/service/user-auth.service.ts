import { Injectable } from "@angular/core";
import {AngularFirestore, AngularFirestoreCollection} from "@angular/fire/compat/firestore";
import * as fAuth from "firebase/auth";
import { MatSnackBar } from "@angular/material/snack-bar";
import { changePage, connLink, generateId, getCurrentDateForDB, presentLoading, presentFullscreenLoading, presentSnackBar } from "../../global";
import { BehaviorSubject, Observable } from "rxjs";
import { Router } from "@angular/router";
import { PagesEnum } from "../types/enums/pages.enum";
import { SnackBarColor } from "../types/enums/snackbar-color.enum";
import { LanguagesEnum } from "../types/enums/languages.enum";
import { HttpClient } from "@angular/common/http";
import { UserComplete } from "node/src/types";
import { MatDialog, MatDialogRef } from "@angular/material/dialog";
import { Capacitor } from "@capacitor/core";
import { User } from "node/src/models/tables/user/user";

// Course interface for the frontend
export interface Course {
  id: number;
  photoLink: string;
  title: string;
  description: string;
  isFavourite?: boolean;
  isComplete?: boolean;
  img?: string;
}

@Injectable({
    providedIn: "root"
})
export class UserAuthService {

    auth = fAuth.getAuth();
    didLoginCheck = false;
    loggedIn = false;

    fAuthStateChangedObservable: BehaviorSubject<any>;
    
    // Observable для уведомления о logout
    logoutObservable: BehaviorSubject<boolean>;

    currentUserComplete:UserComplete = null;

    currentLoadingRef:MatDialogRef<unknown>;
    currentLang:LanguagesEnum = LanguagesEnum.ENGLISH;

    private readonly languageStringToId: { [key: string]: number } = {
      ENGLISH: 1,
      FRENCH: 2
    };

    constructor(private afs: AngularFirestore, private matSnackBar:MatSnackBar, private router:Router, private http:HttpClient,
        private matDialog:MatDialog
    ){
       

        this.fAuthStateChangedObservable = new BehaviorSubject(null);
        this.logoutObservable = new BehaviorSubject(false);

        this.auth.onAuthStateChanged((fAuthUser:fAuth.User)=>{

            new Promise<void>(async (resolve,reject)=>{
                if (fAuthUser){
                    this.loggedIn = true;
    
                    //Try and get out user from the database
                   
                    let idToken = await this.createIdToken();


                    this.http.post(connLink + "/getOrCreateUserComplete", { uid:fAuthUser.uid,idToken,languageId:this.currentLang }).subscribe(
                        (response:any) => {
                            this.currentUserComplete = response;

                            resolve();
                        },
                        (errorObj) => {
                            presentSnackBar("Cannot connect to server",SnackBarColor.DANGER,this.matSnackBar)
                            this.loggedIn =false;
                            this.signOut();
                            
                            reject();
                        }
                    )
                        
                }
                else{
                    this.currentUserComplete = null;
                    this.loggedIn = false;
                    resolve();
                }
            }).finally(()=>{
                this.closeLoading();
                if (this.loggedIn) {
                    changePage(PagesEnum.HOME, this.router);
                }
                else{
                    // Если не авторизован - на страницу входа
                    changePage(PagesEnum.USER_LOGIN, this.router);
                }
                this.didLoginCheck = true;
                this.fAuthStateChangedObservable.next(fAuthUser);

            })
           
        })

    }


    updateLastLanguageId(languageId:LanguagesEnum){

        return new Promise<void>(async (resolve,reject)=>{
            let idToken = await this.createIdToken();
            this.http.post(connLink + "/updateUserLastLanguageId", { uid:this.currentUserComplete.user.uid,idToken,languageId }).subscribe(
                (response:any) => {
                    resolve();
                },
                                (errorObj) => {
                    reject();
                }
            )
        })
       
    }

    signIn(email:string,password:string){
        this.beginLoading();
        return new Promise<void>((resolve,reject)=>{
            fAuth.signInWithEmailAndPassword(this.auth,email,password).then((userInfo)=>{
                resolve();

            }).catch((error)=>{
                this.closeLoading();
                let errorCode = error.code;
                if (errorCode == "auth/invalid-login-credentials" || errorCode == "auth/invalid-credential"){
                    presentSnackBar("Email/Password is incorrect",SnackBarColor.DANGER,this.matSnackBar,"",3000);
                }
                else if (errorCode == "auth/invalid-email"){
                    presentSnackBar("Invalid Email",SnackBarColor.DANGER,this.matSnackBar,"",3000);
                }
                else if (errorCode == "auth/missing-password"){
                    presentSnackBar("Invalid Password",SnackBarColor.DANGER,this.matSnackBar,"",3000);
                }
                else{
                    presentSnackBar("There was an error logging in!",SnackBarColor.DANGER,this.matSnackBar,"",3000);
                }
               
                reject(errorCode);
            })
        })
    }

    signOut(){
        // Очищаем данные пользователя
        this.currentUserComplete = null;
        this.loggedIn = false;
        
        // Уведомляем о logout
        this.logoutObservable.next(true);
        
        // Сначала выходим из Firebase
        return new Promise<void>((resolve,reject)=>{
            fAuth.signOut(this.auth).then(()=>{
                // После успешного выхода переходим на страницу входа
                changePage(PagesEnum.USER_LOGIN,this.router);
                resolve();
            }).catch((error)=>{
                console.error('Error signing out:', error);
                // Даже при ошибке переходим на страницу входа
                changePage(PagesEnum.USER_LOGIN,this.router);
                resolve();
            })
        })
    }

    createEmptyUser(activeLanguageId:LanguagesEnum){
        let user:User = {
            id: 0, // Will be set by database auto-increment
            email: "",
            nickname: "",
            lastLangId: this.languageStringToId[activeLanguageId] || 1,
            isAdmin: false,
            uid: "" 
        }
        return user;
    }

    signUp(email:string,password:string,nickname:string){
        this.beginLoading();

        return new Promise<void>((resolve,reject)=>{

            this.http.post(connLink + "/createUser", { email,nickname,password }).subscribe(
                (response:any) => {
                    resolve();
                },
                (response) => {
                    this.closeLoading();
                    let failedResponse = response.error;
                    if (failedResponse.apiErrorCode){
                        presentSnackBar(failedResponse.apiErrorCode,SnackBarColor.DANGER,this.matSnackBar);
                    }
                    reject();

            })
        })
    }

    beginLoading(){
        if (this.currentLoadingRef == null){
            this.currentLoadingRef = presentLoading(this.matDialog);
        }
    }

    beginFullscreenLoading(message?: string){
        if (this.currentLoadingRef == null){
            this.currentLoadingRef = presentFullscreenLoading(this.matDialog, message);
        }
    }

    closeLoading(){

        if (this.currentLoadingRef != null){
            this.currentLoadingRef.close();
            this.currentLoadingRef = null
        }
    }

    sendPasswordResetEmail(email:string){
        return new Promise<void>((resolve,reject)=>{
            return fAuth.sendPasswordResetEmail(this.auth,email).then(()=>{
                presentSnackBar("A password reset link has been sent to your email!",SnackBarColor.SUCCESS,this.matSnackBar);
                resolve();
            })
            .catch(err=>{
                presentSnackBar("There was an error when trying to send a password recovery link to your email!",SnackBarColor.DANGER,this.matSnackBar);
                reject();
            })
        })
        
    }

    createIdToken(){
        return new Promise((resolve,reject)=>{
          fAuth.getIdToken(this.auth.currentUser,false).then(idToken=>{
            resolve(idToken)
          }).catch(err=>{
            reject(err);
          })
    
          
        })
      }

      testConnection(){
        this.http.post(connLink + "/testConnection", {  }).subscribe(
            (response:any) => {
                presentSnackBar("Success",SnackBarColor.SUCCESS,this.matSnackBar)
            },
            (response) => {
                presentSnackBar("Failure",SnackBarColor.DANGER,this.matSnackBar)


          })
      }

      // Get all courses for the current user
      getCourses(): Observable<Course[]> {
        return new Observable<Course[]>(observer => {
          if (!this.currentUserComplete?.user?.id) {
            observer.error('User not authenticated');
            return;
          }

          // Добавляем userLastLangId в запрос
          const userId = this.currentUserComplete.user.id;
          const userLastLangId = this.currentUserComplete.user.lastLangId;
          this.http.get<Course[]>(`${connLink}/courses?userId=${userId}&userLastLangId=${userLastLangId}`).subscribe(
            (courses: Course[]) => {
              observer.next(courses);
              observer.complete();
            },
            (error: any) => {
              console.error('Error fetching courses:', error);
              observer.error(error);
            }
          );
        });
      }

      // Set course favourite status
      setCourseFavourite(userId: number, courseId: number, isFavourite: boolean): Observable<any> {
        return new Observable<any>(observer => {
          this.http.post(`${connLink}/user-courses/favourite`, {
            userId,
            courseId,
            isFavourite
          }).subscribe(
            (response: any) => {
              observer.next(response);
              observer.complete();
            },
            (error: any) => {
              console.error('Error setting course favourite:', error);
              observer.error(error);
            }
          );
        });
      }

}