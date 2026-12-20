import { MatSnackBar } from "@angular/material/snack-bar";
import { environment } from "./environments/environment";
import { Router } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { LoadingComponent } from "./app/components/loading/loading.component";
import { SnackBarColor } from "./app/types/enums/snackbar-color.enum";
import { PagesEnum } from "./app/types/enums/pages.enum";
import { DialogAlertConfirmComponent } from "./app/components/dialog-alert-confirm/dialog-alert-confirm.component";
import { LoadingPage } from "./app/pages/loading/loading.page";

export const connLink = environment.apiUrl;

export const transitionSpeed:number = 400;

export function generateId(length?:number) {

  if (length == null){
    length = 10;
  }

  let result = generateString(length);
  result = "temp_id_" + result;
  return result;
}


export async function mergeBufferArray(bufferArray: { type: string; data: number[] }[]): Promise<Uint8Array> {
  if (!Array.isArray(bufferArray) || bufferArray.length === 0) {
      throw new Error("Invalid buffer array received");
  }

  // Convert buffer objects to Uint8Arrays
  const uint8Arrays = bufferArray.map(bufObj => new Uint8Array(bufObj.data));

  // Calculate total size and merge all buffers
  const totalSize = uint8Arrays.reduce((sum, buf) => sum + buf.length, 0);
  const mergedBuffer = new Uint8Array(totalSize);

  let offset = 0;
  uint8Arrays.forEach(buf => {
      mergedBuffer.set(buf, offset);
      offset += buf.length;
  });

  return mergedBuffer;
}

export function bufferObjectToArrayBuffer(bufferObject: { type: string; data: number[] }): ArrayBuffer {
  const uint8Array = new Uint8Array(bufferObject.data);
  const mimeType = uint8Array[0] === 0x89 && uint8Array[1] === 0x50 ? "image/png" : "image/jpeg";
  return uint8Array.buffer;
}

export async function processImage(file:File,fileName:string,matDialog:MatDialog, matSnackBar:MatSnackBar){
  let maxMB = 1048576 * 15;
  if (file.size > maxMB){
    presentSnackBar("Large files could take up to 30 seconds to compress. It isn't frozen!",SnackBarColor.DANGER,matSnackBar);
  }

  let loading = presentLoading(matDialog,"Compressing Image");
  let blob:Blob = await compressImage(file, 50, 150);
  const newFileName = `${fileName}.jpg`;
  const compressedFile = new File([blob], newFileName, { type: 'image/jpeg' });
  loading.close();

  return compressedFile;
}

export async function compressImage(
  file: File,
  minSizeKB: number = 50,
  maxSizeKB: number = 150,
  minWidth: number = 350,
  minHeight: number = 250
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      // Only shrink if larger than min
      if (width > minWidth || height > minHeight) {
        const widthRatio = minWidth / width;
        const heightRatio = minHeight / height;
        const scale = Math.max(widthRatio, heightRatio, 1); // Don't upscale
        width = Math.floor(width * scale);
        height = Math.floor(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context error"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.8;
      let attempts = 0;
      const maxAttempts = 10;
      const minQuality = 0.4;

      function tryCompress() {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Compression failed"));
              return;
            }
            const sizeKB = blob.size / 1024;
            if ((sizeKB <= maxSizeKB && sizeKB >= minSizeKB) || attempts >= maxAttempts || quality < minQuality) {
              resolve(blob);
            } else {
              quality -= 0.1;
              attempts++;
              tryCompress();
            }
          },
          "image/jpeg",
          quality
        );
      }
      tryCompress();
    };
    img.onerror = () => reject(new Error("Image loading error"));
  });
}

export function arrayBufferToBlob(buffer: ArrayBuffer, mimeType: string = "application/octet-stream"): Blob {
  return new Blob([buffer], { type: mimeType });
}

export function presentAlertConfirm(header:string, message:string, dialog:MatDialog) {
  return new Promise<boolean>(async (resolve,reject)=>{
    let dialogRef = dialog.open(DialogAlertConfirmComponent, {
      width: '400px',
      maxHeight: '90vh',
      panelClass: 'custom-dialog-container',
      data: {title:header, message:message}
    });

    dialogRef.afterClosed().subscribe(result => {
      if (!result){
        result = false;
      }
      console.log("RESULT",result);
      resolve(result);
    })
  
  })
  
}


export async function presentSnackBar(message:string, snackbarColor:SnackBarColor, snackBar:MatSnackBar, closeMessage?:string, duration?:number) {
    if (!duration){
      duration = 5000;
    }
    await snackBar.open(message, closeMessage, {
      panelClass: ['app-toast', snackbarColor],
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'bottom'
    });
  
    return;
  }
export function changePage(url:PagesEnum, router:Router){
  const routeMap: Record<PagesEnum, string> = {
    [PagesEnum.USER_LOGIN]: '/user-login',
    [PagesEnum.HOME]: '/home',
    [PagesEnum.TEST]: '/test',
    [PagesEnum.ADMIN]: '/admin',
    [PagesEnum.LOADING]: '/home',
    [PagesEnum.ERROR]: '/error'
  };

  router.navigateByUrl(routeMap[url] ?? '/home');
}

export function presentLoading(dialog:MatDialog,message?:string) {
  if (!message){
    message = "Loading...";
  }
  let dialogRef = presentDialog(dialog,LoadingComponent,{message},true,"175px","80px");
  return dialogRef;
}

export function presentFullscreenLoading(dialog:MatDialog,message?:string) {
  if (!message){
    message = "LOADING STUFF...";
  }
  let dialogRef = presentDialog(dialog,LoadingPage,{message},true,"100vw","100dvh");
  return dialogRef;
}


export function presentDialog(dialog:MatDialog,component:any,data:any,disableClose:boolean = false,width:string = "93vw",height:string = "97vh"){

    let dialogRef = dialog.open(component, {
        height,
        width,
        data: data,
        maxWidth: "100vw",
        disableClose: disableClose
    });
    return dialogRef;
}


export function convertLocalDateToUTCMySQLString(date:Date){
  console.log(date)
  let utc:string = date.toISOString().slice(0, 19).replace('T', ' ');
  return utc;
}

//Converts our utcString (mysql) into a date object
export function convertUTCDateStringToUTCDate(dateString:string){

  let myDate = new Date(dateString);

  let utcDate = new Date(Date.UTC(myDate.getFullYear(), myDate.getMonth(), myDate.getDate(), myDate.getHours(), myDate.getMinutes(), myDate.getSeconds(), myDate.getMilliseconds()));
  
  console.log("CONVERT UTC DATE",utcDate)
  return utcDate;
  
  /*
  dateString += " UTC";
  console.log("UTC STRING TEST",dateString)
  return new Date(dateString).toJSON();
  */
}

export function getNumberSuffix(num:number) {
  let j = num % 10,
      k = num % 100;
  if (j === 1 && k !== 11) {
      return num + "st";
  }
  if (j === 2 && k !== 12) {
      return num + "nd";
  }
  if (j === 3 && k !== 13) {
      return num + "rd";
  }
  return num + "th";
}

export function copyToClipboard(text:string,matSnackBar:MatSnackBar){
  const selBox = document.createElement('textarea');
  selBox.style.position = 'fixed';
  selBox.style.left = '0';
  selBox.style.top = '0';
  selBox.style.opacity = '0';
  selBox.value = text;
  document.body.appendChild(selBox);
  selBox.focus();
  selBox.select();
  document.execCommand('copy');
  document.body.removeChild(selBox);

  presentSnackBar("Copied to clipboard",SnackBarColor.SUCCESS,matSnackBar)
}

//Convert utc string to local date 
//NOTE: IF DATE SENT IN IS NOT IN UTC, YOU WILL GET AN INCORRECT LOCAL DATE
export function convertUTCStringToLocalDate(utcString:string){
  utcString += " UTC";
  var localDate = new Date(utcString);
  localDate = new Date(localDate.toString());
  return localDate;
}


export function getFormattedDateStringFromLocalDate(date:Date){

  let timeOfDayText = "";
  let hours = date.getHours();
  console.log("hours",hours)
  if (hours > 12){
    hours = hours - 12;
    console.log("hours is now",hours)
    timeOfDayText = "PM";
  }
  else{
    timeOfDayText = "AM";
  }
  let minutes = date.getMinutes().toString();
  if (Number(minutes) < 10){
    minutes = "0" + minutes;
  }

  let datePart = [
    date.getMonth() + 1,
    date.getDate(),
    date.getFullYear()
  ].map((n, i) => n.toString().padStart(i === 2 ? 4 : 2, "0")).join("/");
  let timePart = [
    hours,
    minutes
  ].map((n, i) => n.toString()).join(":");

  timePart += timeOfDayText;
  return datePart + " " + timePart;
}

export function getCurrentDateForDB(){
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export function generateString(length?:number) {

  if (length == null){
    length = 10;
  }

  var result           = '';
  var characters       = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  var charactersLength = characters.length;
  for ( var i = 0; i < length; i++ ) {
    result += characters.charAt(Math.floor(Math.random() * 
    charactersLength));
 }
 return result;
}

export function updateObjKeepingRef(sourceObj: any, newObj: any): void {
  Object.keys(newObj).forEach(key => {
    // if value is object and instance is not Date
    if (newObj[key] && typeof newObj[key] === 'object' && sourceObj[key] && !(newObj[key] instanceof Date)) {
      updateObjKeepingRef(sourceObj[key], newObj[key]);
    } else {
      // updating properties
      sourceObj[key] = newObj[key];
    }
  });
}

export function getTimeBetweenTwoDates(pastDate:Date,futureDate:Date,longMessage:boolean){

    var secondBetweenTwoDate = Math.abs((futureDate.getTime() - pastDate.getTime()) / 1000);

    let minutes = Math.floor(secondBetweenTwoDate / 60);

    let hours = Math.floor(minutes/60); // => 4 => the times 3 fits into 13  

    let days = Math.floor (hours/24);

    let lastMessageTime = "";
    if (Math.floor(minutes) == 0){
      lastMessageTime = "Now";
    }
    else if (minutes < 60){
      lastMessageTime = minutes + (longMessage == true ? " minute" : " min") + (minutes == 1 ? "" : "s") + (longMessage == true ? " ago" : "");
    }
    else if (hours < 24){
      lastMessageTime = hours + (hours == 1 ? " hour" : " hours") + (longMessage == true ? " ago" : "");
    }
    else{
      lastMessageTime = days + (days == 1 ? " day" : " days") + (longMessage == true ? " ago" : "");
    }

    return lastMessageTime;
}