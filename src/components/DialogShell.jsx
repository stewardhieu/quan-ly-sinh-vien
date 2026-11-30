import { useEffect, useId, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
].join(', ');

// Tracks open modal IDs so stacked modals (e.g. MultiValueSelectModal above KPI Modal)
// route Escape and Tab trapping strictly to the topmost dialog.
const openDialogStack = [];

export const useDialogFocus = ({ isOpen, onClose, initialFocusRef, closeOnEsc = true }) => {
    const dialogRef = useRef(null);
    const prevFocusedRef = useRef(null);
    const onCloseRef = useRef(onClose);
    const dialogId = useId();

    onCloseRef.current = onClose;

    useEffect(() => {
        if (!isOpen) return;

        prevFocusedRef.current = document.activeElement;
        openDialogStack.push(dialogId);

        const focusTimer = setTimeout(() => {
            if (initialFocusRef?.current) {
                initialFocusRef.current.focus();
                return;
            }
            const container = dialogRef.current;
            if (!container) return;
            if (container.contains(document.activeElement)) return;
            const firstFocusable = container.querySelector(FOCUSABLE_SELECTOR);
            if (firstFocusable) firstFocusable.focus();
            else container.focus();
        }, 40);

        const handleKeyDown = (e) => {
            if (openDialogStack[openDialogStack.length - 1] !== dialogId) return;

            if (closeOnEsc && e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onCloseRef.current?.();
                return;
            }

            if (e.key === 'Tab') {
                const container = dialogRef.current;
                if (!container) return;
                const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR))
                    .filter((el) => el.offsetParent !== null || el === document.activeElement);
                if (focusables.length === 0) {
                    e.preventDefault();
                    container.focus();
                    return;
                }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey) {
                    if (document.activeElement === first || !container.contains(document.activeElement)) {
                        e.preventDefault();
                        last.focus();
                    }
                } else if (document.activeElement === last || !container.contains(document.activeElement)) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);

        return () => {
            clearTimeout(focusTimer);
            window.removeEventListener('keydown', handleKeyDown, true);
            const idx = openDialogStack.lastIndexOf(dialogId);
            if (idx !== -1) openDialogStack.splice(idx, 1);

            const prev = prevFocusedRef.current;
            if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
                setTimeout(() => prev.focus({ preventScroll: true }), 0);
            }
        };
    }, [isOpen, dialogId, closeOnEsc, initialFocusRef]);

    return dialogRef;
};
