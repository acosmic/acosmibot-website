import { forwardRef, useLayoutEffect, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { variableDeletion, variableRanges } from './templateVariables';
import './TemplateField.css';

type TemplateProps = { value: string; variables: readonly string[] };

function highlighted(value: string, ranges: ReturnType<typeof variableRanges>) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end } of ranges) {
    parts.push(value.slice(cursor, start), <span className="template-variable" key={start}>{value.slice(start, end)}</span>);
    cursor = end;
  }
  parts.push(value.slice(cursor));
  return parts;
}

export function TemplateText({ value, variables }: TemplateProps) {
  return <>{highlighted(value, variableRanges(value, variables))}</>;
}

function TemplateEditor({ variables, value, children }: TemplateProps & { children: ReactNode }) {
  const layer = useRef<HTMLSpanElement>(null);
  const ranges = variableRanges(value, variables);

  useLayoutEffect(() => {
    const copy = layer.current!;
    const field = copy.previousElementSibling as HTMLTextAreaElement | HTMLInputElement;
    const multiline = field instanceof HTMLTextAreaElement;
    function scroll() {
      copy.scrollTop = field.scrollTop;
      copy.scrollLeft = field.scrollLeft;
    }
    function align() {
      const style = getComputedStyle(field);
      // Browsers disagree on whether input.clientLeft includes its padding.
      // Clip single-line text to the content box so it scrolls with the caret.
      Object.assign(copy.style, {
        left: multiline ? field.clientLeft + 'px' : `calc(${style.borderLeftWidth} + ${style.paddingLeft})`,
        right: multiline ? 'auto' : `calc(${style.borderRightWidth} + ${style.paddingRight})`,
        top: field.clientTop + 'px',
        width: multiline ? field.clientWidth + 'px' : 'auto',
        height: field.clientHeight + 'px',
        fontFamily: style.fontFamily, fontWeight: style.fontWeight, fontSize: style.fontSize,
        letterSpacing: style.letterSpacing, textAlign: style.textAlign, tabSize: style.tabSize,
        textTransform: style.textTransform, wordSpacing: style.wordSpacing,
        padding: multiline ? style.padding : '0',
        lineHeight: multiline ? style.lineHeight : field.clientHeight + 'px',
        whiteSpace: multiline ? 'pre-wrap' : 'pre',
      });
      scroll();
    }
    const observer = new ResizeObserver(align);
    observer.observe(field);
    field.addEventListener('scroll', scroll);
    align();
    return () => {
      observer.disconnect();
      field.removeEventListener('scroll', scroll);
    };
  }, []);

  useLayoutEffect(() => {
    const field = layer.current!.previousElementSibling as HTMLTextAreaElement | HTMLInputElement;
    // WebKit decides what to delete before beforeinput, so select the variable
    // on keydown. Let the native edit preserve the caret, validation and undo.
    function selectVariable(inputType: string) {
      const range = variableDeletion(ranges, field.selectionStart!, field.selectionEnd!, inputType);
      if (range) field.setSelectionRange(range.start, range.end);
      return range;
    }
    function keyDown(event: Event) {
      if (!(event instanceof KeyboardEvent) || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          field.readOnly || field.disabled) return;
      if (event.key === 'Backspace') selectVariable('deleteContentBackward');
      if (event.key === 'Delete') selectVariable('deleteContentForward');
    }
    function beforeInput(event: Event) {
      if (!(event instanceof InputEvent) || event.isComposing || event.defaultPrevented ||
          field.readOnly || field.disabled) return;
      // Virtual keyboards can send only beforeinput, without a keydown.
      if (selectVariable(event.inputType) && event.cancelable) {
        event.preventDefault();
        field.setRangeText('', field.selectionStart!, field.selectionEnd!, 'start');
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: event.inputType }));
      }
    }
    field.addEventListener('keydown', keyDown);
    field.addEventListener('beforeinput', beforeInput);
    return () => {
      field.removeEventListener('keydown', keyDown);
      field.removeEventListener('beforeinput', beforeInput);
    };
  }, [ranges]);

  return (
    <span className="template-field">
      {children}
      <span className="template-field__tokens" aria-hidden="true" ref={layer}>
        {highlighted(value, ranges)}{'\u200b'}
      </span>
    </span>
  );
}

export const TemplateField = forwardRef<HTMLTextAreaElement, TemplateProps & TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ variables, value, ...props }, ref) => (
    <TemplateEditor variables={variables} value={value}>
      <textarea {...props} ref={ref} value={value} />
    </TemplateEditor>
  ),
);
TemplateField.displayName = 'TemplateField';

export const TemplateInput = forwardRef<HTMLInputElement, TemplateProps & InputHTMLAttributes<HTMLInputElement>>(
  ({ variables, value, ...props }, ref) => (
    <TemplateEditor variables={variables} value={value}>
      <input {...props} ref={ref} type="text" value={value} />
    </TemplateEditor>
  ),
);
TemplateInput.displayName = 'TemplateInput';
