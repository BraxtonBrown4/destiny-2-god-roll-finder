const snakeCase = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

// Pass owned schema metadata and index columns in their declared order.
export function validateSqliteNames({ table, columns, indexes }) {
  const errors = [];
  if (!snakeCase.test(table) || !table.endsWith('s') || /(?:ss|us|is)$/.test(table)) {
    errors.push(`Table "${table}" must use plural snake_case (for example, weapon_perks).`);
  }

  for (const column of columns) {
    if (!snakeCase.test(column)) errors.push(`Column "${table}.${column}" must use snake_case.`);
  }

  for (const { name, columns: indexColumns } of indexes) {
    const expected = `idx_${table}_${indexColumns.join('_')}`;
    if (!snakeCase.test(name) || name !== expected) {
      errors.push(`Index "${name}" on "${table}" must follow idx_<table>_<columns> (${expected}).`);
    }
  }
  return errors;
}
