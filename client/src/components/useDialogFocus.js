import { useEffect } from 'react';

const focusableSelector = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function useDialogFocus(dialogRef, initialFocusRef) {
    useEffect(() => {
        const previous = document.activeElement;
        const dialog = dialogRef.current;
        (initialFocusRef?.current || dialog?.querySelector(focusableSelector) || dialog)?.focus();

        const trapFocus = (event) => {
            if (event.key !== 'Tab' || !dialog) return;
            const focusable = [...dialog.querySelectorAll(focusableSelector)].filter((element) => element.getClientRects().length);
            if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
            const first = focusable[0];
            const last = focusable.at(-1);
            if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
                event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
                event.preventDefault(); first.focus();
            }
        };
        document.addEventListener('keydown', trapFocus);
        return () => { document.removeEventListener('keydown', trapFocus); previous?.focus?.(); };
    }, [dialogRef, initialFocusRef]);
}
