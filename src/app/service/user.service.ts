
/*
import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Injectable({
  providedIn: 'root',
})

export class UserService {
  
  //If null, we are logged out
  //On sign up/login set this user variable to the user variable in the response data
  user:any = null
  
  private apiUrl = 'http://localhost:3000/';

  constructor(private http: HttpClient) {}
  getToken() {
    const token = localStorage.getItem("userSessionToken");

    if (token) {
      this.signInWithToken(token)
        .then(response => {
        })
        .catch(error => {
          console.error("Token sign-in failed:", error);
          localStorage.removeItem("userSessionToken"); // Clear invalid token
        });
    } else {
    }
  }

  createUser(email: string, password: string): Promise<any> {
    return new Promise((resolve,reject)=>{
      this.http.post(this.apiUrl + "userSignUp", { email, password }).subscribe(
        (response:any) =>{
          localStorage.setItem("userSessionToken", response.userComplete.userSession.sessionToken);
          this.user = response.userComplete.user;
          resolve(response);
        },  
        error =>{
          reject(error.error.message)
        }
      )
    })
  }
  checkUser(email: string, password: string): Promise<any> {
    return new Promise((resolve,reject)=>{
      this.http.post(this.apiUrl + "userSignInWithEmailPass", { email, password }).subscribe(
        (response:any) =>{
          localStorage.setItem("userSessionToken", response.userComplete.userSession.sessionToken);
          this.user = response.userComplete.user;
          resolve(response);
        },
        error =>{
          reject(error.error.message)
        }
      )
    })
  }
  
  signInWithToken(token: string) {
    return new Promise((resolve,reject)=>{
      this.http.post(this.apiUrl + "userSignInWithToken", { token }).subscribe(
        (response:any) =>{
          localStorage.setItem("userSessionToken", response.userComplete.userSession.sessionToken);
          this.user = response.userComplete.user;
          resolve(response);
        },
        error =>{
          reject(error.error.message)
        }
      )
    })
  }
  changeUser(email: string, password: string) {
    // Логика изменения пользователя
  }
}
*/