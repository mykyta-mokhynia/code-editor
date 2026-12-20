import bcrypt from 'bcryptjs';

// Helper function to hash the password
export async function hashPassword (password: string) {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
};

function validateEmail(email:string) {
  return String(email)
    .toLowerCase()
    .match(
      /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
    );
};


function snakeToCamelObjArray(objArray:any[]){
    for (var i = 0; i < objArray.length; i++){
        var obj = objArray[i];
        snakeToCamelObj(obj);
    }
}

/**
 * Converts a .svg URL to .png if applicable.
 * If the input is not a valid URL or doesn't end with .svg, returns the original string.
 *
 * @param {string | null} originalUrl - The original .svg URL
 * @returns {string | null} - Modified .png URL or original if not applicable
 */
export function convertSvgToPngUrl(originalUrl: string | null): string | null {
  if (!originalUrl) return null;

  try {
    const url = new URL(originalUrl);
    if (url.pathname.endsWith('.svg')) {
      url.pathname = url.pathname.replace(/\.svg$/, '.png');
    }
    return url.toString();
  } catch (err) {
    console.warn('⚠️ Invalid icon URL:', originalUrl);
    return originalUrl; // fallback to original if malformed
  }
}


function snakeToCamelObj(obj:any){
  if (obj != null && obj != undefined){
    var keys = Object.keys(obj);
    for (var j = 0; j < keys.length; j++){
        var oldKey:PropertyKey = keys[j];
        var newKey:PropertyKey = snakeToCamelString(oldKey);
        if (oldKey !== newKey) {
            Object.defineProperty(obj, newKey,
                Object.getOwnPropertyDescriptor(obj, oldKey)!);
            delete obj[oldKey];
        }

        if (typeof obj[newKey] === 'object'){
            snakeToCamelObjArray([obj[newKey]]);
        }
    }
  }
}

function snakeToCamelString(str:string) {
    str = str.replace(/([-_][a-z])/g, group =>
    group
    .toUpperCase()
    .replace('-', '')
    .replace('_', '')

    
  );

  str = str.replace("_","");
  return str;
}

function camelToSnake(str:string){
    return str.replace(/[A-Z]/g, (letter, index) => { return index == 0 ? letter.toLowerCase() : '_'+ letter.toLowerCase();});
}
  
function generateToken(length?:number){
    length = length == null ? 20: length;
    //edit the token allowed characters
    var a:any = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890".split("");
    var b:any = [];  
    for (var i=0; i<length; i++) {
        var j = (Math.random() * (a.length-1)).toFixed(0);
        b[i] = a[j];
    }
    return b.join("");
}
//["test1","test2"] to ("test1","test2")
//The purpose of this is to use an array in the "IN" condition of an SQL query
//includeAllRecordsOnEmptyList: Deleting: Delete all records if true and list is empty. Selecting: Grab all records if true and list is empty
//If we are using this for a NOT IN delete, choose whether we want to delete all records if list sent in is empty
function convertArrayToBrackets(arr:any[],forceToNumber:boolean,includeAllRecordsOnEmptyList:boolean = true,debug:boolean = false){

    //Clone array so we don't mess anything up
    let cloneArr = JSON.parse(JSON.stringify(arr));

    if (debug){
      console.log("clonearr",cloneArr)
    }

    for (let i = 0; i < cloneArr.length; i++){
      let arrayVal = cloneArr[i];

      if (debug){
        console.log("checking array val",arrayVal)
      }

      //If forceToNumber, and value isn't a number, set to null
      if (forceToNumber){
        if (isNaN(parseInt(arrayVal))){
          arrayVal = null;
        }
        else{
          arrayVal = Number(arrayVal);
        }
      }

      //Remove null val from array
      if (debug){
        console.log("finished array val",arrayVal)
      }
      if (arrayVal == null || arrayVal == undefined){
        cloneArr.splice(i,1);
        i--;
      }
      else{
        cloneArr[i] = arrayVal;
      }

      
    }

    if (debug){
      console.log("clonearr finished",cloneArr)

    }

    let val = ""
    //Query will error if it's empty so we add -1 as a default
    if (cloneArr.length == 0 || cloneArr == null || cloneArr == undefined){
      if (includeAllRecordsOnEmptyList){
        val = "(false)";

      }
      else{
        val = "(null)";
      }
    }
    else{

        val = JSON.stringify(cloneArr);
    
        val = val.replace(/\[/g,'(');
        val = val.replace(/\]/g,')');
    }

  
    
    return val;
}


async function getCurrentDateForDB(): Promise<string> {
  return new Promise((resolve, reject) => {
    const utcTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
    resolve(utcTime);
    /*
    ntpClient.getNetworkTime("pool.ntp.org", 123, (err, date) => {
      if (err) {
        console.error("NTP error:", err);
        // Fall back to local UTC time if NTP fails
        const fallback = new Date().toISOString().slice(0, 19).replace('T', ' ');
        return resolve(fallback);
      }

      
    });*/
  });
}



function createHash(plainText:string, callback:any) {
    bcrypt.genSalt(10, function(err:any, salt:any) {
     if (err) 
       return callback(err);
 
     bcrypt.hash(plainText, salt, function(err:any, hash:any) {
       return callback(err, hash);
     });
   });
 };
 
 function compareHash(plainText:string, hash:string, callback:any) {
    bcrypt.compare(plainText, hash, function(err:any, isMatch:any) {   
        return err == null ?
            callback(null, isMatch) :
            callback(err);
    });
 };
 
  function generateId(length?:number) {

    if (length == null){
      length = 10;
    }
  
    let result = generateString(length);
    result = "temp_id_" + result;
    return result;
  }

  function generateString(length?:number) {

    if (length == null){
      length = 10;
    }
  
    var result           = '';
    var characters       = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    var charactersLength = characters.length;
    for ( var i = 0; i < length; i++ ) {
      result += characters.charAt(Math.floor(Math.random() * 
      charactersLength));
   };
   return result;
  }

  //Take a date and convert it to UTC string for mysql
  export function convertLocalDateToUTCString(date:Date){
    console.log(date)
    if (date == null){
      date = new Date();
    }
    else if (typeof(date) == "string"){
      date = new Date(date);
    }
    //Created formatted utc date that can be stored in mysql
    let utcString:string =  date.getUTCFullYear() + "-" + (date.getUTCMonth() + 1) +"-" + date.getUTCDate() + " " + date.getUTCHours() + ":" + date.getUTCMinutes() + ":" + date.getUTCSeconds();
    return utcString;
  }

export {generateString,generateId,snakeToCamelObj,validateEmail,convertArrayToBrackets,snakeToCamelString,camelToSnake,snakeToCamelObjArray,generateToken,getCurrentDateForDB,createHash,compareHash};