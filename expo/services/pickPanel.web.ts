export function pickPanel():Promise<string|null>{
  return new Promise((resolve,reject)=>{
    const input=document.createElement("input");
    input.type="file";input.accept="application/pdf";
    input.oncancel=()=>resolve(null);
    input.onchange=()=>{
      const file=input.files?.[0];
      if(!file)return resolve(null);
      if(file.size>3145728)return reject(Error("size"));
      const reader=new FileReader();
      reader.onerror=()=>reject(Error("read"));
      reader.onload=()=>resolve(String(reader.result).split(",")[1]||null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
