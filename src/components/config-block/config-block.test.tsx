import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import ConfigBlock from "./index";

describe("bloco de configuração compartilhado",()=>{
  it("permite abrir apenas o bloco selecionado",()=>{
    function Example(){
      const [open,setOpen]=useState<string|null>(null);
      return <>{["Asaas","Modalidades"].map(title=><ConfigBlock key={title} title={title} icon={<svg/>} open={open===title} onToggle={()=>setOpen(v=>v===title?null:title)}><p>Conteúdo {title}</p></ConfigBlock>)}</>;
    }
    render(<Example/>);
    const first=screen.getByText("Asaas").closest("details")!;
    const second=screen.getByText("Modalidades").closest("details")!;
    expect(first.open).toBe(false);
    fireEvent.click(screen.getByText("Asaas"));
    expect(first.open).toBe(true);
    fireEvent.click(screen.getByText("Modalidades"));
    expect(first.open).toBe(false);
    expect(second.open).toBe(true);
  });
});
