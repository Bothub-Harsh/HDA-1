const { AppError } = require('./errorHandler');

const TASK_STATUSES = ['Pending', 'In Progress', 'Completed'];
const TASK_PRIORITIES = ['Low', 'Medium', 'High'];
const SORTABLE_FIELDS = ['created_at', 'updated_at', 'due_date', 'priority', 'title'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ensurePlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object', 400);
  }
}

function parsePositiveIntId(rawId, label = 'ID') {
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  const parsed = Number.parseInt(rawId, 10);
  if (parsed <= 0 || parsed > 2147483647) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return parsed;
}

function validateRegisterInput(body) {
  ensurePlainObject(body);
  const errors = {};

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 100) {
    errors.name = 'Name must be between 2 and 100 characters';
  }

  if (!email || email.length > 255 || !EMAIL_REGEX.test(email)) {
    errors.email = 'Please provide a valid email address';
  }

  if (password.length < 8 || password.length > 128) {
    errors.password = 'Password must be between 8 and 128 characters';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  return { name, email, password };
}

function validateLoginInput(body) {
  ensurePlainObject(body);
  const errors = {};

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !EMAIL_REGEX.test(email)) {
    errors.email = 'Please provide a valid email address';
  }

  if (!password || password.length > 128) {
    errors.password = 'Password is required';
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  return { email, password };
}

function parseDueDate(rawValue, errors) {
  if (rawValue === undefined) {
    return undefined;
  }
  if (rawValue === null || rawValue === '') {
    return null;
  }
  if (typeof rawValue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
    errors.due_date = 'Due date must be formatted as YYYY-MM-DD';
    return undefined;
  }

  const [year, month, day] = rawValue.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    errors.due_date = 'Due date is not a valid calendar date';
    return undefined;
  }

  return rawValue;
}

function validateTaskFields(body, { isCreate }) {
  ensurePlainObject(body);
  const errors = {};
  const result = {};

  if (isCreate || body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 1 || title.length > 200) {
      errors.title = 'Title is required and must be at most 200 characters';
    } else {
      result.title = title;
    }
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string') {
      errors.description = 'Description must be a string';
    } else if (body.description.length > 2000) {
      errors.description = 'Description must be at most 2000 characters';
    } else {
      result.description = body.description.trim();
    }
  } else if (isCreate) {
    result.description = '';
  }

  if (body.status !== undefined) {
    if (!TASK_STATUSES.includes(body.status)) {
      errors.status = `Status must be one of: ${TASK_STATUSES.join(', ')}`;
    } else {
      result.status = body.status;
    }
  } else if (isCreate) {
    result.status = 'Pending';
  }

  if (body.priority !== undefined) {
    if (!TASK_PRIORITIES.includes(body.priority)) {
      errors.priority = `Priority must be one of: ${TASK_PRIORITIES.join(', ')}`;
    } else {
      result.priority = body.priority;
    }
  } else if (isCreate) {
    result.priority = 'Medium';
  }

  const parsedDueDate = parseDueDate(body.due_date, errors);
  if (parsedDueDate !== undefined) {
    result.due_date = parsedDueDate;
  } else if (isCreate && body.due_date === undefined) {
    result.due_date = null;
  }

  if (!isCreate && Object.keys(result).length === 0 && Object.keys(errors).length === 0) {
    throw new AppError('At least one task field must be provided to update', 400);
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Validation failed', 400, errors);
  }

  return result;
}

function validateTaskStatusInput(body) {
  ensurePlainObject(body);
  if (!TASK_STATUSES.includes(body.status)) {
    throw new AppError(
      `Status must be one of: ${TASK_STATUSES.join(', ')}`,
      400,
      { status: `Status must be one of: ${TASK_STATUSES.join(', ')}` }
    );
  }
  return body.status;
}

function validateTaskFilters(query) {
  const filters = {};
  const errors = {};

  if (query.status && query.status !== 'All') {
    if (!TASK_STATUSES.includes(query.status)) {
      errors.status = `Status filter must be one of: ${TASK_STATUSES.join(', ')}`;
    } else {
      filters.status = query.status;
    }
  }

  if (query.priority && query.priority !== 'All') {
    if (!TASK_PRIORITIES.includes(query.priority)) {
      errors.priority = `Priority filter must be one of: ${TASK_PRIORITIES.join(', ')}`;
    } else {
      filters.priority = query.priority;
    }
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    filters.search = query.search.trim().slice(0, 100);
  }

  if (query.sortBy) {
    if (!SORTABLE_FIELDS.includes(query.sortBy)) {
      errors.sortBy = `sortBy must be one of: ${SORTABLE_FIELDS.join(', ')}`;
    } else {
      filters.sortBy = query.sortBy;
    }
  } else {
    filters.sortBy = 'created_at';
  }

  const rawOrder = typeof query.order === 'string' ? query.order.toLowerCase() : 'desc';
  if (rawOrder !== 'asc' && rawOrder !== 'desc') {
    errors.order = 'order must be asc or desc';
  } else {
    filters.order = rawOrder;
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError('Invalid query parameters', 400, errors);
  }

  return filters;
}

module.exports = {
  TASK_STATUSES,
  TASK_PRIORITIES,
  parsePositiveIntId,
  validateRegisterInput,
  validateLoginInput,
  validateTaskFields,
  validateTaskStatusInput,
  validateTaskFilters,
};
