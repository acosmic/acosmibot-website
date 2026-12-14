import { forwardRef, useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; variables: string[] };

/** Keep editing, wrapping, selection and form validation in the native textarea.
 * The non-interactive copy only adds color to supported substitution tokens. */
export const TemplateField = forwardRef<HTMLTextAreaElement, Props>(
  ({ variables, value = '', ...props }, ref) => {
    const layer = useRef<HTMLDivElement>(null);
    function align() {
      const copy = layer.current;
      const field = copy?.previousElementSibling;
      if (copy && field?.clientWidth) {
        copy.style.width = field.clientWidth + 'px';
        copy.scrollTop = field.scrollTop;
      }
    }
    useLayoutEffect(() => {
      const field = layer.current?.previousElementSibling;
      if (!field) return;
      const observer = new ResizeObserver(align);
      observer.observe(field);
      align();
      return () => observer.disconnect();
    }, []);
    useLayoutEffect(align, [value]);
    return (
      <div className="template-field">
        <textarea {...props} ref={ref} value={value} onScroll={align} />
        <div className="template-field__tokens" aria-hidden="true" ref={layer}>
          {value.split(/(\{\w+\})/).map((text, i) => variables.includes(text)
            ? <span key={i}>{text}</span> : text)}
          {'\n'}
        </div>
      </div>
    );
  },
);
TemplateField.displayName = 'TemplateField';
