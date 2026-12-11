import logoNexoElo from "@/assets/logo.png";
import logoNexoCeo from "@/assets/logoNexoCeo.png";

export const CARD_WIDTH_CM = 15;
export const CARD_HEIGHT_CM = 22;
export const CARD_DPI = 300;
export const CARD_WIDTH = Math.round(CARD_WIDTH_CM / 2.54 * CARD_DPI);
export const CARD_HEIGHT = Math.round(CARD_HEIGHT_CM / 2.54 * CARD_DPI);
const W = 1500, H = 2200;
const INK = "#09182c", MUTED = "#42536a", GREEN = "#08c99a", BLUE = "#0864ed";

// Keep the provider identity inside the fixed card frame. Measure actual
// rendered text instead of using character counts or shrinking the whole card.
export function linhasNomeAgenda(name: string, measure: (value: string) => number, maxWidth: number): string[] {
  const normalized = name.trim().replace(/\s+/g, " ") || "Agenda pública";
  if (measure(normalized) <= maxWidth) return [normalized];

  const words = normalized.split(" ");
  let best: string[] | undefined;
  let bestWidth = Infinity;
  for (let i = 1; i < words.length; i++) {
    const first = words.slice(0, i).join(" ");
    const second = words.slice(i).join(" ");
    const width = Math.max(measure(first), measure(second));
    if (width <= maxWidth && width < bestWidth) {
      best = [first, second];
      bestWidth = width;
    }
  }
  if (best) return best;

  // If the full name cannot fit on two lines, keep only the first name.
  if (measure(words[0]) <= maxWidth) return [words[0]];

  // A single exceptionally long word is shortened, never stretched.
  const characters = Array.from(words[0]);
  while (characters.length && measure(characters.join("") + "…") > maxWidth) characters.pop();
  return [characters.length ? characters.join("") + "…" : "…"];
}

// Canvas exports normally declare 96 DPI. Replace the PNG pHYs chunk so
// print software can infer the intended physical dimensions at 300 DPI.
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function pngWithPrintDensity(bytes: Uint8Array): ArrayBuffer {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const signature = [137,80,78,71,13,10,26,10];
  if (bytes.length < 33 || !signature.every((v,i) => bytes[i] === v)) throw new Error("PNG inválido");
  const chunk = new Uint8Array(21);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9);
  chunk.set([112,72,89,115], 4); // pHYs
  const ppm = Math.round(CARD_DPI / 0.0254);
  cv.setUint32(8, ppm); cv.setUint32(12, ppm); chunk[16] = 1;
  cv.setUint32(17, crc32(chunk.subarray(4,17)));
  const parts: Uint8Array[] = [bytes.subarray(0,8)];
  let offset = 8, inserted = false, ended = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset), end = offset + 12 + length;
    if (end > bytes.length) throw new Error("PNG truncado");
    const kind = String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    if (kind !== "pHYs") parts.push(bytes.subarray(offset,end));
    if (kind === "IHDR" && !inserted) { parts.push(chunk); inserted = true; }
    offset = end;
    if (kind === "IEND") { ended = true; break; }
  }
  if (!inserted || !ended) throw new Error("PNG inválido");
  const output = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let cursor = 0;
  for (const part of parts) { output.set(part, cursor); cursor += part.length; }
  return output.buffer;
}

function loadImage(src: string, external = false): Promise<HTMLImageElement> {
  return new Promise((resolve,reject) => {
    const img = new Image();
    if (external) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Falha ao carregar imagem"));
    img.src = src;
  });
}

function optionalImage(src: string | null | undefined, external = false) {
  return src ? loadImage(src,external).catch(() => null) : Promise.resolve(null);
}

export async function gerarCartaoAgenda(svg: SVGSVGElement, name: string, photoUrl?: string | null): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  const sx = CARD_WIDTH/W, sy = CARD_HEIGHT/H;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const vb = (clone.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  const modules = vb[2];
  if (vb.length !== 4 || !Number.isInteger(modules) || modules <= 0 || modules !== vb[3]) throw new Error("QR inválido");
  // Rasterize on an integer module grid. The white frame adds quiet zone
  // beyond the QR's own margin, without changing its encoded booking URL.
  const qrPixels = Math.max(modules, Math.floor(650*sx/modules)*modules);
  clone.setAttribute("width", String(qrPixels));
  clone.setAttribute("height", String(qrPixels));
  const qrUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type:"image/svg+xml;charset=utf-8"}));
  try {
    const [qr,photo,elo,ceo] = await Promise.all([loadImage(qrUrl),optionalImage(photoUrl,true),optionalImage(logoNexoElo),optionalImage(logoNexoCeo)]);
    // Use the same logical coordinates for every provider and print resolution.
    ctx.setTransform(sx,0,0,sy,0,0);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const font = (weight: number,size: number) => { ctx.font = weight+" "+size+"px Poppins, Arial, sans-serif"; };
    const text = (value: string,x: number,y: number,size: number,weight=400,color=INK,maxWidth?: number) => {
      font(weight,size); ctx.fillStyle=color;
      if (maxWidth) ctx.fillText(value,x,y,maxWidth); else ctx.fillText(value,x,y);
    };
    const round = (x:number,y:number,w:number,h:number,r:number) => {ctx.beginPath();ctx.roundRect(x,y,w,h,r);};
    const gradient = (x1:number,y1:number,x2:number,y2:number) => {
      const g=ctx.createLinearGradient(x1,y1,x2,y2);g.addColorStop(0,GREEN);g.addColorStop(1,BLUE);return g;
    };
    const line = (x1:number,y1:number,x2:number,y2:number,color:string,width=3) => {
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    };
    const contain = (img:HTMLImageElement,x:number,y:number,w:number,h:number) => {
      const ratio=Math.min(w/img.naturalWidth,h/img.naturalHeight);
      const iw=img.naturalWidth*ratio, ih=img.naturalHeight*ratio;
      ctx.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
    };
    const strokePath = (color:string, draw:()=>void) => {
      ctx.beginPath();ctx.lineWidth=8;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=color;draw();ctx.stroke();
    };
    // Soft paper background and branded sweeping ribbons.
    const paper=ctx.createLinearGradient(0,0,W,H);
    paper.addColorStop(0,"#ffffff");paper.addColorStop(.55,"#f3f8ff");paper.addColorStop(1,"#ffffff");
    ctx.fillStyle=paper;ctx.fillRect(0,0,W,H);
    ctx.fillStyle="#e8f4fb";ctx.beginPath();ctx.moveTo(W,660);ctx.bezierCurveTo(1130,1010,1050,1340,730,1520);ctx.bezierCurveTo(1080,1350,1340,1110,W,980);ctx.closePath();ctx.fill();
    ctx.fillStyle="#edf9f6";ctx.beginPath();ctx.moveTo(0,1580);ctx.bezierCurveTo(230,1310,330,1250,520,1200);ctx.bezierCurveTo(230,1500,160,1690,0,1900);ctx.closePath();ctx.fill();
    ctx.fillStyle=gradient(0,0,350,330);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(425,0);ctx.bezierCurveTo(220,54,74,260,0,470);ctx.closePath();ctx.fill();
    ctx.fillStyle="#08d4a5";ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(270,0);ctx.bezierCurveTo(130,38,45,98,0,175);ctx.closePath();ctx.fill();
    ctx.fillStyle=gradient(150,2170,1500,1950);ctx.beginPath();ctx.moveTo(0,H);ctx.lineTo(0,2135);ctx.bezierCurveTo(220,2040,440,2190,770,2180);ctx.bezierCurveTo(1140,2170,1385,2050,W,1900);ctx.lineTo(W,H);ctx.closePath();ctx.fill();

    // Provider identity, including the actual profile picture when available.
    round(220,105,1060,260,54);ctx.fillStyle="#ffffff";ctx.fill();ctx.lineWidth=4;ctx.strokeStyle=gradient(220,105,1280,365);ctx.stroke();
    const py=137,ps=196, identityGap=37, nameMaxWidth=705;
    const nameSize=88, nameLineHeight=96;
    font(750,nameSize);
    const nameLines=linhasNomeAgenda(name,value=>ctx.measureText(value).width,nameMaxWidth);
    const nameWidth=Math.max(...nameLines.map(value=>ctx.measureText(value).width));
    const identityWidth=ps+identityGap*2+nameWidth;
    const px=(W-identityWidth)/2;
    const identityDivider=px+ps+identityGap;
    const nameX=identityDivider+identityGap;
    ctx.save();round(px,py,ps,ps,40);ctx.clip();ctx.fillStyle="#e0f5f2";ctx.fillRect(px,py,ps,ps);
    if(photo){
      const ratio=Math.max(ps/photo.naturalWidth,ps/photo.naturalHeight);
      const iw=photo.naturalWidth*ratio,ih=photo.naturalHeight*ratio;
      ctx.drawImage(photo,px+(ps-iw)/2,py+(ps-ih)/2,iw,ih);
    }else{
      const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join("");
      text(initials||"N",px+ps/2,py+ps/2,72,750,"#087e79");
    }
    ctx.restore();line(identityDivider,150,identityDivider,320,INK,3);
    ctx.textAlign="left";
    nameLines.forEach((value,index)=>{
      const y=235+(index-(nameLines.length-1)/2)*nameLineHeight;
      text(value,nameX,y,nameSize,750,INK);
    });
    ctx.textAlign="center";

    // Main message: split heading to match the two-tone reference.
    font(800,100);
    const left="Agende seu ",right="horário",total=ctx.measureText(left+right).width;
    const start=(W-total)/2;
    ctx.textAlign="left";text(left,start,465,100,800,INK);
    const rightX=start+ctx.measureText(left).width;text(right,rightX,465,100,800,BLUE);
    ctx.beginPath();ctx.moveTo(rightX+8,525);ctx.quadraticCurveTo(rightX+180,505,rightX+360,519);ctx.strokeStyle=GREEN;ctx.lineWidth=9;ctx.lineCap="round";ctx.stroke();
    ctx.textAlign="center";
    text("Escolha o serviço, o profissional e o melhor horário",750,580,40,400,MUTED,1320);
    text("para você, de forma rápida e prática.",750,633,40,400,MUTED,1320);

    // QR panel and four scanner corners (not part of the encoded symbol).
    const bx=380,by=715,bs=740;
    ctx.save();ctx.shadowColor="rgba(15,48,89,.16)";ctx.shadowBlur=38;ctx.shadowOffsetY=16;
    round(bx,by,bs,bs,52);ctx.fillStyle="#ffffff";ctx.fill();ctx.restore();
    const corner=(x:number,y:number,dx:number,dy:number,color:string)=>{
      strokePath(color,()=>{ctx.moveTo(x,y+dy*115);ctx.lineTo(x,y+dy*48);ctx.quadraticCurveTo(x,y,x+dx*48,y);ctx.lineTo(x+dx*115,y);});
    };
    corner(330,665,1,1,"#0bb6a8");corner(1170,665,-1,1,"#139bed");
    corner(330,1505,1,-1,GREEN);corner(1170,1505,-1,-1,BLUE);
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.imageSmoothingEnabled=false;
    ctx.drawImage(qr,Math.round((CARD_WIDTH-qrPixels)/2),Math.round((by+bs/2)*sy-qrPixels/2),qrPixels,qrPixels);
    ctx.restore();

    // Scanning instruction with a custom phone outline.
    const pill=ctx.createLinearGradient(175,0,1325,0);pill.addColorStop(0,"#d5faf0");pill.addColorStop(1,"#dbeafe");
    round(170,1545,1160,165,82);ctx.fillStyle=pill;ctx.fill();
    ctx.save();ctx.translate(304,1627);ctx.rotate(.15);
    strokePath(GREEN,()=>{ctx.roundRect(-36,-60,72,120,13);});line(-12,-47,12,-47,GREEN,6);line(-12,45,12,45,GREEN,6);ctx.restore();
    line(400,1575,400,1680,"#1c4560",3);
    ctx.textAlign="left";
    text("Aponte a câmera do seu celular e",444,1598,39,400,INK,810);
    text("agende em segundos.",444,1660,57,800,BLUE,810);ctx.textAlign="center";

    // Benefits with simple, print-friendly vector icons.
    const benefit=(x:number,label:string,detail:string,color:string,kind:number)=>{
      const y=1790;
      if(kind===0){
        strokePath(color,()=>{ctx.roundRect(x-39,y-33,78,68,10);ctx.moveTo(x-39,y-12);ctx.lineTo(x+39,y-12);ctx.moveTo(x-20,y-46);ctx.lineTo(x-20,y-24);ctx.moveTo(x+20,y-46);ctx.lineTo(x+20,y-24);});
        text("24",x,y+12,28,750,color);
      }else if(kind===1){
        strokePath(color,()=>{ctx.moveTo(x+14,y-45);ctx.lineTo(x-30,y+5);ctx.lineTo(x-4,y+5);ctx.lineTo(x-16,y+45);ctx.lineTo(x+33,y-8);ctx.lineTo(x+6,y-8);ctx.closePath();});
      }else{
        strokePath(color,()=>{ctx.arc(x,y,40,0,Math.PI*2);});
        strokePath(color,()=>{ctx.moveTo(x-17,y);ctx.lineTo(x-4,y+14);ctx.lineTo(x+20,y-15);});
      }
      ctx.textAlign="left";text(label,x+66,y-15,32,500,INK,275);text(detail,x+66,y+27,35,750,INK,275);ctx.textAlign="center";
    };
    benefit(142,"Agendamento","24h","#08b794",0);line(530,1745,530,1840,"#c4d3df");
    benefit(600,"Sem","complicação",BLUE,1);line(985,1745,985,1840,"#c4d3df");
    benefit(1052,"Mais","praticidade","#08b794",2);

    // Official assets used by the application, not generated lookalike logos.
    const brandIconSize=112, brandIconGap=13, brandDividerGap=32;
    const eloIconWidth=elo?brandIconSize+brandIconGap:0;
    const ceoIconWidth=ceo?brandIconSize+brandIconGap:0;
    font(800,66);
    const eloWidth=eloIconWidth+Math.min(ctx.measureText("NexoElo").width,370);
    font(750,62);
    const ceoNameWidth=Math.min(ctx.measureText("NexoCeo").width,420);
    font(500,27);
    const ceoTaglineWidth=Math.min(ctx.measureText("Atenda. Agende. Cresça.").width,420);
    const ceoWidth=ceoIconWidth+Math.max(ceoNameWidth,ceoTaglineWidth);
    const brandStart=(W-eloWidth-ceoWidth-2*brandDividerGap)/2;
    const brandDivider=brandStart+eloWidth+brandDividerGap;
    const ceoStart=brandDivider+brandDividerGap;
    if(elo)contain(elo,brandStart,1913,brandIconSize,brandIconSize);
    if(ceo)contain(ceo,ceoStart,1913,brandIconSize,brandIconSize);
    ctx.textAlign="left";text("NexoElo",brandStart+eloIconWidth,1970,66,800,INK,370);
    text("NexoCeo",ceoStart+ceoIconWidth,1955,62,750,INK,420);
    text("Atenda. Agende. Cresça.",ceoStart+ceoIconWidth,2011,27,500,"#079c85",420);ctx.textAlign="center";
    line(brandDivider,1905,brandDivider,2040,"#b5c5d1",3);
    round(485,2070,530,70,35);ctx.strokeStyle=gradient(485,2070,1015,2140);ctx.lineWidth=3;ctx.stroke();
    text("nexoceo.com.br",750,2105,35,600,INK);
    line(260,2105,452,2105,"#1599d8");line(1048,2105,1240,2105,"#1599d8");

    const png = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Falha ao gerar PNG")),"image/png"));
    const bytes = new Uint8Array(await png.arrayBuffer());
    return new Blob([pngWithPrintDensity(bytes)],{type:"image/png"});
  }finally{URL.revokeObjectURL(qrUrl);}
}
