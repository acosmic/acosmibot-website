import React from 'react';
import { useGuildRoles } from '@/hooks/useGuildRoles';

import { RoleName } from './RoleName';
import './role-picker.css';

interface RoleMultiSelectProps {
  required?: boolean;
  guildId: string;
  value: string[];
  onChange: (value: string[]) => void;
  label?: string;
  /** Hint shown while no roles are selected */
  placeholder?: string;
  disabled?: boolean;
  /** Streaming has a separate @everyone checkbox. */
  excludeEveryone?: boolean;
  assignableOnly?: boolean;
}

export const RoleMultiSelect: React.FC<RoleMultiSelectProps> = ({
  guildId,
  value,
  onChange,
  label,
  placeholder = 'No roles selected',
  required = false,
  disabled = false,
  excludeEveryone = false,
  assignableOnly = false,
}) => {
  const { data: allRoles, isLoading } = useGuildRoles(guildId);
  const roles = allRoles?.filter(role => (!excludeEveryone || role.id !== guildId) && (!assignableOnly || (!role.managed && role.id !== guildId)));

  const toggleRole = (roleId: string) => {
    if (disabled) return;
    if (value.includes(roleId)) {
      onChange(value.filter(id => id !== roleId));
    } else {
      onChange([...value, roleId]);
    }
  };

  const invalid = required && !disabled && !isLoading &&
    (!value.length || value.some(id => !roles?.some(role => role.id === id)));
  return (
    <fieldset className="role-picker" disabled={disabled} data-problem={invalid}>
      {label && <legend className={required ? 'required-label' : ''}>{label}</legend>}
      <div className="role-picker__selected">
        {!value.length && <small>{isLoading ? 'Loading roles…' : placeholder}</small>}
        {value.map(id => {
          const role = roles?.find(r => r.id === id);
          return (
            <button type="button" key={id} className="role-picker__remove"
              aria-label={`Remove ${role?.name ?? 'unavailable role'}`} onClick={() => toggleRole(id)}>
              <RoleName role={role} /><span aria-hidden>×</span>
            </button>
          );
        })}
      </div>
      {!!roles?.length && (
        <div className="role-picker__list">
          {roles.map(role => (
            <label key={role.id}>
              <input type="checkbox" checked={value.includes(role.id)} disabled={disabled}
                onChange={() => toggleRole(role.id)} />
              <RoleName role={role} />
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
};
