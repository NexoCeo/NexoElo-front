import { type ReactNode } from "react";
import { FaChevronDown } from "react-icons/fa";
import styles from "./style.module.css";

export default function ConfigBlock({ title, icon, open, onToggle, disabled = false, bodyClassName, children }: {
  title: string; icon: ReactNode; open: boolean; onToggle: () => void;
  disabled?: boolean; bodyClassName?: string; children: ReactNode;
}) {
  return <details className={styles.block} open={open}>
    <summary className={styles.toggle} aria-disabled={disabled || undefined} onClick={event => {
      event.preventDefault();
      if (!disabled) onToggle();
    }}>{icon}<span>{title}</span><FaChevronDown aria-hidden="true"/></summary>
    <div className={`${styles.body} ${bodyClassName ?? ""}`}>{children}</div>
  </details>;
}

export function ConfigBlocksSkeleton({ count, label }: { count: number; label: string }) {
  return <div className={styles.skeletonList} role="status" aria-label={label} aria-busy="true">
    {Array.from({length:count},(_,i)=><div className={styles.block} key={i} aria-hidden="true"><div className={styles.toggle}>
      <i className={styles.placeholder} style={{width:18}}/><i className={styles.placeholder} style={{width: i%2?220:190,maxWidth:"60%"}}/><i className={styles.placeholder} style={{width:13,marginLeft:"auto"}}/>
    </div></div>)}
  </div>;
}
