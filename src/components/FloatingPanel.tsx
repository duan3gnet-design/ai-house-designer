import type { ReactNode } from 'react';

interface FloatingPanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

export default function FloatingPanel({ title, onClose, children, width }: FloatingPanelProps) {
  return (
    <div className="floating-panel" style={width ? { width } : undefined}>
      <div className="floating-panel-header">
        <span>{title}</span>
        <button type="button" className="floating-panel-close" onClick={onClose} title="Đóng">✕</button>
      </div>
      <div className="floating-panel-body">{children}</div>
    </div>
  );
}
