import React, { useState, useEffect, useRef } from 'react';

interface TonnageInputProps {
  value: number | '' | undefined;
  onChange: (value: number | '') => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  maxDecimals?: number;
}

function numberToPtBrInput(val: number | '' | undefined): string {
  if (val === '' || val === undefined || val === null || Number.isNaN(val)) return '';
  return String(val).replace('.', ',');
}

/**
 * Campo de entrada para Tonelagem (Peso Carregado / Peso Descarregado).
 * Bloqueia completamente o caractere ponto (.) para evitar erro de milhar
 * e aceita apenas números e vírgula (,) como separador decimal (ex: 50,00).
 */
const TonnageInput: React.FC<TonnageInputProps> = ({
  value,
  onChange,
  placeholder = 'Ex: 50,00',
  className = 'w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600',
  disabled = false,
  required = false,
  id,
  maxDecimals = 3,
}) => {
  const [text, setText] = useState<string>(() => numberToPtBrInput(value));
  const [dotBlockedWarning, setDotBlockedWarning] = useState(false);
  const warningTimerRef = useRef<number | null>(null);

  // Sync external programmatic updates (e.g., modal open or "Usar saldo" button)
  useEffect(() => {
    const parsedLocal = text === '' ? '' : Number(text.replace(',', '.'));
    if (value === '' || value === undefined) {
      if (text !== '' && text !== ',') setText('');
    } else if (parsedLocal !== value) {
      setText(numberToPtBrInput(value));
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) window.clearTimeout(warningTimerRef.current);
    };
  }, []);

  const triggerDotWarning = () => {
    setDotBlockedWarning(true);
    if (warningTimerRef.current) window.clearTimeout(warningTimerRef.current);
    warningTimerRef.current = window.setTimeout(() => setDotBlockedWarning(false), 2600);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === '.' || e.code === 'NumpadDecimal' && e.key === '.') {
      e.preventDefault();
      triggerDotWarning();
      return;
    }
    if (['e', 'E', '+', '-'].includes(e.key)) {
      e.preventDefault();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;

    // Se o usuário tentou inserir/colar ponto, bloqueia e avisa
    if (raw.includes('.')) {
      triggerDotWarning();
    }

    // Remove qualquer caractere que não seja dígito ou vírgula (bloqueando ponto!)
    let sanitized = raw.replace(/[^0-9,]/g, '');

    // Permite no máximo uma vírgula
    const firstComma = sanitized.indexOf(',');
    if (firstComma !== -1) {
      const intPart = sanitized.slice(0, firstComma);
      const decPart = sanitized.slice(firstComma + 1).replace(/,/g, '').slice(0, maxDecimals);
      sanitized = `${intPart},${decPart}`;
    }

    setText(sanitized);

    if (sanitized === '' || sanitized === ',') {
      onChange('');
      return;
    }

    const numeric = Number(sanitized.replace(',', '.'));
    if (Number.isFinite(numeric)) {
      onChange(numeric);
    }
  };

  return (
    <div>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onKeyDown={handleKeyDown}
        onChange={handleChange}
        placeholder={placeholder}
        className={`${className} ${dotBlockedWarning ? 'border-amber-500 ring-1 ring-amber-500/40' : ''}`}
        disabled={disabled}
        required={required}
      />
      {dotBlockedWarning && (
        <p className="mt-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
          Ponto (.) não permitido. Use vírgula para decimais (ex: 50,00).
        </p>
      )}
    </div>
  );
};

export default TonnageInput;
