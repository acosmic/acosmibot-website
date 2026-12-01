import React from 'react';

/** A field's error line, tied to its input by id. */
export const FieldError: React.FC<{ id: string; text: string | null | undefined }> = ({ id, text }) => (
  text ? <p id={id} className="stream-designs__field-error" role="alert">{text}</p> : null
);
