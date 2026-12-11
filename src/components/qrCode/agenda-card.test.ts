import { describe, expect, it } from "vitest";
import { CARD_WIDTH, CARD_HEIGHT, pngWithPrintDensity, linhasNomeAgenda } from "./agenda-card";

function chunk(kind: string, data: number[]) {
  const bytes = new Uint8Array(data.length + 12);
  new DataView(bytes.buffer).setUint32(0,data.length);
  bytes.set(Array.from(kind,c=>c.charCodeAt(0)),4);
  bytes.set(data,8);
  return [...bytes];
}

describe("cartão da agenda para impressão",()=>{
  it("usa dimensões de 15 × 22 cm a 300 DPI",()=>{
    expect([CARD_WIDTH,CARD_HEIGHT]).toEqual([1772,2598]);
  });
  it("substitui densidade legada por um único pHYs de 300 DPI",()=>{
    const bytes = new Uint8Array([137,80,78,71,13,10,26,10,...chunk("IHDR",[0,0,0,1,0,0,0,1,8,2,0,0,0]),...chunk("pHYs",[0,0,14,196,0,0,14,196,1]),...chunk("IEND",[])]);
    const output = new Uint8Array(pngWithPrintDensity(bytes));
    const view = new DataView(output.buffer);
    const kinds: string[]=[];
    let offset=8;
    while(offset<output.length){
      const size=view.getUint32(offset),kind=String.fromCharCode(...output.subarray(offset+4,offset+8));
      kinds.push(kind);
      if(kind==="pHYs"){
        expect(size).toBe(9);
        expect(view.getUint32(offset+8)).toBe(11811);
        expect(view.getUint32(offset+12)).toBe(11811);
        expect(output[offset+16]).toBe(1);
      }
      offset+=size+12;
    }
    expect(kinds).toEqual(["IHDR","pHYs","IEND"]);
  });
});

describe("nome do prestador no cartão",()=>{
  const measure=(value:string)=>Array.from(value).length*10;
  it("preserva nomes curtos em uma linha",()=>{
    expect(linhasNomeAgenda("Beleza +",measure,100)).toEqual(["Beleza +"]);
  });
  it("distribui nomes maiores em até duas linhas sem exceder a largura",()=>{
    const lines=linhasNomeAgenda("Studio Beleza Premium",measure,150);
    expect(lines).toEqual(["Studio Beleza","Premium"]);
    expect(lines.every(line=>measure(line)<=150)).toBe(true);
  });
  it("usa o primeiro nome quando o nome completo não cabe em duas linhas",()=>{
    expect(linhasNomeAgenda("Studio Beleza Premium Internacional",measure,110)).toEqual(["Studio"]);
  });
  it("abrevia uma palavra excepcionalmente longa",()=>{
    expect(linhasNomeAgenda("Estabelecimento",measure,80)).toEqual(["Estabel…"]);
  });
});
