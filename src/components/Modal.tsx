import type { ReactNode } from 'react';

interface ModalProps {
    title: string;
    onClose: () => void;
    closeLabel: string;
    children: ReactNode;
}

export default function Modal({ title, onClose, closeLabel, children }: ModalProps) {
    return (
        <div className="modal-backdrop" role="presentation" onMouseDown={event => {
            if (event.target === event.currentTarget) onClose();
        }}>
            <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
                <header className="modal-header">
                    <h2>{title}</h2>
                    <button type="button" className="icon-button" onClick={onClose} aria-label={closeLabel}>×</button>
                </header>
                {children}
            </section>
        </div>
    );
}
