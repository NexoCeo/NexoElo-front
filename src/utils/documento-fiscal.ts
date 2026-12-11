// CPF and numeric/alphanumeric CNPJ share a single field.
export const normalizeDocumento = (value?: string | null) => (value ?? "").trim().toUpperCase().replace(/[. /-]/g, "");
export function formatDocumento(value?: string | null) {
  const doc = normalizeDocumento(value);
  if (/^[0-9]{11}$/.test(doc)) return `${doc.slice(0,3)}.${doc.slice(3,6)}.${doc.slice(6,9)}-${doc.slice(9)}`;
  if (/^[A-Z0-9]{12}[0-9]{2}$/.test(doc)) return `${doc.slice(0,2)}.${doc.slice(2,5)}.${doc.slice(5,8)}/${doc.slice(8,12)}-${doc.slice(12)}`;
  return value?.trim() ?? "";
}
export function documentoValido(value: string) {
  const doc = normalizeDocumento(value);
  if (!doc) return !value.trim();
  if (/^[0-9]{11}$/.test(doc) && !doc.split("").every(c=>c===doc[0])) {
    const dv = (n:number) => { const r = Array.from(doc.slice(0,n)).reduce((sum,c,i)=>sum+Number(c)*(n+1-i),0)%11; return r<2?0:11-r; };
    return Number(doc[9])===dv(9) && Number(doc[10])===dv(10);
  }
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(doc) || doc.slice(0,12).split("").every(c=>c===doc[0])) return false;
  const dv = (weights:number[]) => { const r=weights.reduce((sum,w,i)=>sum+(doc.charCodeAt(i)-48)*w,0)%11; return r<2?0:11-r; };
  return Number(doc[12])===dv([5,4,3,2,9,8,7,6,5,4,3,2]) && Number(doc[13])===dv([6,5,4,3,2,9,8,7,6,5,4,3,2]);
}
