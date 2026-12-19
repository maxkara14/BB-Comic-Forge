const TABBABLE = 'button, input, select, textarea, a[href], [tabindex]';

function available(node) {
    return node?.isConnected && node.tabIndex >= 0 && !node.matches(':disabled')
        && !node.closest('[inert], [hidden]') && node.getClientRects().length > 0
        && getComputedStyle(node).visibility !== 'hidden';
}

// Host popups use native modal dialogs and handle their own keyboard events.
export function activateDialog(root, { trigger = document.activeElement, initial, close, covered, fallback }) {
    const dialog = root.querySelector('[role="dialog"]');
    const onKey = event => {
        if (event.defaultPrevented || event.isComposing || !['Tab', 'Escape'].includes(event.key)) return;
        if (covered?.() || document.querySelector('dialog:modal')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) close();
            return;
        }
        const controls = Array.from(dialog.querySelectorAll(TABBABLE)).filter(available);
        const first = controls[0] || dialog;
        const last = controls.at(-1) || dialog;
        if (!controls.includes(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    };
    document.addEventListener('keydown', onKey, true);
    const start = dialog.querySelector(initial);
    (available(start) ? start : dialog).focus();

    root.releaseFocus = () => {
        document.removeEventListener('keydown', onKey, true);
        root.releaseFocus = null;
        const target = trigger?.isConnected ? trigger : trigger?.id && document.getElementById(trigger.id);
        (available(target) ? target : fallback?.())?.focus({ preventScroll: true });
    };
}
