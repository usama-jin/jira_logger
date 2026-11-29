import React, { useState, useCallback, useRef, useEffect } from 'react';
import { 
  AlertOctagon, 
  AlertTriangle, 
  CheckCircle2, 
  Info, 
  X, 
  Copy, 
  Check 
} from 'lucide-react';
import { ToastContext } from './ToastContext.jsx';
import './Toast.css';

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isExiting: true } : t))
    );
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 280);
  }, []);

  const addToast = useCallback(
    ({ type = 'error', title, message, detail, duration = 7000, category }) => {
      const id = Date.now().toString() + Math.random().toString(36).substring(2, 7);

      const defaultCategory = {
        error: 'Upload Error',
        warning: 'Warning',
        success: 'Success',
        info: 'Information'
      }[type] || 'Notice';

      const newToast = {
        id,
        type,
        title: title || (type === 'error' ? 'Error' : 'Notification'),
        message,
        detail,
        duration,
        category: category || defaultCategory,
        isExiting: false
      };

      setToasts((prev) => [...prev, newToast]);
      return id;
    },
    []
  );

  const toastHelpers = {
    error: (title, message, options = {}) =>
      addToast({ type: 'error', title, message, ...options }),
    warning: (title, message, options = {}) =>
      addToast({ type: 'warning', title, message, ...options }),
    success: (title, message, options = {}) =>
      addToast({ type: 'success', title, message, duration: 4500, ...options }),
    info: (title, message, options = {}) =>
      addToast({ type: 'info', title, message, ...options }),
    dismiss: dismissToast,
    clear: () => setToasts([])
  };

  return (
    <ToastContext.Provider value={toastHelpers}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="toast-container" role="region" aria-label="Notifications">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const remainingTimeRef = useRef(toast.duration);
  const timerStartRef = useRef(0);
  const timerTimeoutRef = useRef(null);

  useEffect(() => {
    if (toast.duration <= 0) return;

    timerStartRef.current = Date.now();
    timerTimeoutRef.current = setTimeout(() => {
      onDismiss(toast.id);
    }, toast.duration);

    return () => {
      if (timerTimeoutRef.current) {
        clearTimeout(timerTimeoutRef.current);
      }
    };
  }, [toast.id, toast.duration, onDismiss]);

  const handleMouseEnter = () => {
    setIsHovered(true);
    if (timerTimeoutRef.current) {
      clearTimeout(timerTimeoutRef.current);
      timerTimeoutRef.current = null;
    }
    const elapsed = Date.now() - timerStartRef.current;
    remainingTimeRef.current = Math.max(0, remainingTimeRef.current - elapsed);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    if (remainingTimeRef.current > 0) {
      timerStartRef.current = Date.now();
      timerTimeoutRef.current = setTimeout(() => {
        onDismiss(toast.id);
      }, remainingTimeRef.current);
    } else {
      onDismiss(toast.id);
    }
  };

  const handleCopy = () => {
    const errorText = [
      `[${toast.category}] ${toast.title}`,
      toast.message,
      toast.detail ? `Details: ${toast.detail}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard?.writeText(errorText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const renderIcon = () => {
    switch (toast.type) {
      case 'warning':
        return <AlertTriangle size={20} />;
      case 'success':
        return <CheckCircle2 size={20} />;
      case 'info':
        return <Info size={20} />;
      case 'error':
      default:
        return <AlertOctagon size={20} />;
    }
  };

  return (
    <div
      className={`toast-item toast-${toast.type} ${toast.isExiting ? 'exiting' : ''}`}
      role="alert"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="toast-content-wrapper">
        <div className="toast-icon-container">{renderIcon()}</div>
        <div className="toast-body">
          <div className="toast-header-row">
            {toast.category && <span className="toast-badge">{toast.category}</span>}
            <h4 className="toast-title">{toast.title}</h4>
          </div>

          {toast.message && <p className="toast-message">{toast.message}</p>}

          {toast.detail && (
            <div className="toast-detail-container">
              <span className="toast-detail-label">Specific Issue Details:</span>
              <div>{toast.detail}</div>
            </div>
          )}

          <div className="toast-actions">
            {(toast.detail || toast.type === 'error') && (
              <button
                type="button"
                className="toast-action-btn"
                onClick={handleCopy}
                title="Copy error information to clipboard"
              >
                {copied ? <Check size={13} style={{ color: 'var(--success-text)' }} /> : <Copy size={13} />}
                <span>{copied ? 'Copied Details' : 'Copy Error Details'}</span>
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          className="toast-close-btn"
          onClick={() => onDismiss(toast.id)}
          aria-label="Close notification"
        >
          <X size={16} />
        </button>
      </div>

      {toast.duration > 0 && (
        <div className="toast-progress-track">
          <div
            className="toast-progress-fill"
            style={{
              animationDuration: `${toast.duration}ms`,
              animationPlayState: isHovered ? 'paused' : 'running'
            }}
          />
        </div>
      )}
    </div>
  );
}
