const { z } = require('zod');
const { DateTime } = require('luxon');

const nullableText = z.string().trim().max(500).nullable().optional();
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  value => DateTime.fromISO(value, { zone: 'utc' }).isValid,
  'Ngày không hợp lệ.'
);
const instant = z.iso.datetime({ offset: true });
const taskPublicId = z.string().regex(/^tsk_[1-9]\d*$/);
const password = z.string().min(8).max(72).refine(
  value => Buffer.byteLength(value, 'utf8') <= 72,
  'Mật khẩu không được vượt quá 72 byte.'
);

const timeWindow = z.object({
  active: z.boolean(),
  start: localTime,
  end: localTime
}).refine(value => !value.active || value.start < value.end, {
  message: 'Giờ kết thúc phải sau giờ bắt đầu khi khung giờ đang bật.'
});

const timezone = z.string().trim().min(1).max(100).refine(value => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Múi giờ IANA không hợp lệ.');

const preferredHours = z.object({
  morning: timeWindow,
  afternoon: timeWindow,
  evening: timeWindow
}).refine(value => {
  const activeWindows = Object.values(value)
    .filter(window => window.active)
    .sort((a, b) => a.start.localeCompare(b.start));
  return activeWindows.every((window, index) =>
    index === 0 || activeWindows[index - 1].end <= window.start
  );
}, 'Các khung giờ đang bật không được chồng lấn.');

const registerSchema = z.object({
  fullName: z.string().trim().min(1).max(150),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  studentId: z.string().trim().max(50).optional().nullable(),
  password
}).strict();

const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(1).max(72)
}).strict();

const avatarInput = z.string().trim().max(500000).refine(
  val => /^https?:\/\//i.test(val) || /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(val),
  'Ảnh đại diện phải là đường dẫn URL hợp lệ hoặc ảnh tải lên từ thiết bị.'
);

const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(150).optional(),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()).optional(),
  studentId: nullableText,
  studentYear: z.number().int().min(1).max(4).nullable().optional(),
  major: nullableText,
  university: nullableText,
  avatar: avatarInput.nullable().optional(),
  preferredHours: preferredHours.optional(),
  breakMinutes: z.number().int().min(0).max(180).optional(),
  timezone: timezone.optional(),
  emailReminder: z.boolean().optional(),
  browserReminder: z.boolean().optional()
}).strict().refine(value => Object.keys(value).length > 0, {
  message: 'Cần có ít nhất một trường để cập nhật.'
});

const classFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  code: nullableText,
  room: nullableText,
  lecturer: nullableText,
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: localTime,
  endTime: localTime,
  semesterStart: localDate.nullable().optional(),
  semesterEnd: localDate.nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional()
}).strict();

const classSchema = classFieldsSchema.refine(value => value.startTime < value.endTime, {
  message: 'Giờ kết thúc phải sau giờ bắt đầu.',
  path: ['endTime']
}).refine(value => !value.semesterStart || !value.semesterEnd || value.semesterStart <= value.semesterEnd, {
  message: 'Ngày kết thúc học kỳ không được trước ngày bắt đầu.',
  path: ['semesterEnd']
});

const classUpdateSchema = classFieldsSchema.partial().strict().refine(value => Object.keys(value).length > 0, {
  message: 'Cần có ít nhất một trường để cập nhật.'
}).refine(value => !value.startTime || !value.endTime || value.startTime < value.endTime, {
  message: 'Giờ kết thúc phải sau giờ bắt đầu.',
  path: ['endTime']
}).refine(value => !value.semesterStart || !value.semesterEnd || value.semesterStart <= value.semesterEnd, {
  message: 'Ngày kết thúc học kỳ không được trước ngày bắt đầu.',
  path: ['semesterEnd']
});

const taskFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: nullableText,
  description: z.string().trim().max(10000).nullable().optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low']),
  status: z.enum(['todo', 'inprogress', 'done']),
  progress: z.number().int().min(0).max(100),
  estimatedHours: z.number().positive().max(1000).nullable().optional(),
  deadline: instant.nullable().optional()
}).strict();

const taskSchema = taskFieldsSchema.extend({
  priority: z.enum(['urgent', 'high', 'medium', 'low']).default('medium'),
  status: z.enum(['todo', 'inprogress', 'done']).default('todo'),
  progress: z.number().int().min(0).max(100).default(0)
}).strict().refine(value => value.status !== 'done' || value.progress === 100, {
  message: 'Công việc hoàn thành phải có tiến độ 100%.',
  path: ['progress']
}).refine(value => value.progress !== 100 || value.status === 'done', {
  message: 'Công việc đạt 100% phải có trạng thái hoàn thành.',
  path: ['status']
});

const taskUpdateSchema = taskFieldsSchema.partial().strict().refine(value => Object.keys(value).length > 0, {
  message: 'Cần có ít nhất một trường để cập nhật.'
}).refine(value => value.status !== 'done' || value.progress === undefined || value.progress === 100, {
  message: 'Công việc hoàn thành phải có tiến độ 100%.',
  path: ['progress']
}).refine(value => value.progress !== 100 || value.status === 'done', {
  message: 'Công việc đạt 100% phải có trạng thái hoàn thành.',
  path: ['status']
});

const scheduleRequestSchema = z.object({
  taskIds: z.array(taskPublicId).min(1).max(100),
  days: z.number().int().min(1).max(30).default(7),
  breakMinutes: z.number().int().min(0).max(180).optional()
}).strict().refine(value => new Set(value.taskIds).size === value.taskIds.length, {
  message: 'Danh sách taskIds không được chứa ID trùng lặp.',
  path: ['taskIds']
});

const schedulePlanItemSchema = z.object({
  taskId: taskPublicId,
  date: localDate,
  startTime: localTime,
  endTime: localTime,
  durationMinutes: z.number().int().positive(),
  taskTitle: z.string().trim().min(1).max(200).optional(),
  subject: z.string().nullable().optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low']).optional(),
  estimatedHours: z.number().positive().nullable().optional(),
  deadline: instant.nullable().optional()
}).strict().refine(value => value.startTime < value.endTime, {
  message: 'Giờ kết thúc phải sau giờ bắt đầu.',
  path: ['endTime']
});

const scheduleApplySchema = z.object({
  plan: z.array(schedulePlanItemSchema).min(1).max(100),
  breakMinutes: z.number().int().min(0).max(180),
  timezone
}).strict().refine(value =>
  new Set(value.plan.map(item => item.taskId)).size === value.plan.length,
{
  message: 'Mỗi công việc chỉ được xuất hiện một lần trong phương án.',
  path: ['plan']
});

const workScheduleFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  workplace: nullableText,
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  workDate: localDate.nullable().optional(),
  startTime: localTime,
  endTime: localTime,
  startDate: localDate.nullable().optional(),
  endDate: localDate.nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional()
}).strict();

const workScheduleSchema = workScheduleFieldsSchema
  .refine(value => (value.dayOfWeek !== undefined && value.dayOfWeek !== null) || (value.workDate !== undefined && value.workDate !== null), {
    message: 'Cần có thứ trong tuần (lịch lặp) hoặc ngày làm việc cụ thể.',
    path: ['dayOfWeek']
  })
  .refine(value => value.startTime < value.endTime, {
    message: 'Giờ kết thúc phải sau giờ bắt đầu.',
    path: ['endTime']
  })
  .refine(value => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
    message: 'Ngày kết thúc không được trước ngày bắt đầu.',
    path: ['endDate']
  });

const workScheduleUpdateSchema = workScheduleFieldsSchema.partial().strict()
  .refine(value => Object.keys(value).length > 0, {
    message: 'Cần có ít nhất một trường để cập nhật.'
  })
  .refine(value => !value.startTime || !value.endTime || value.startTime < value.endTime, {
    message: 'Giờ kết thúc phải sau giờ bắt đầu.',
    path: ['endTime']
  })
  .refine(value => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
    message: 'Ngày kết thúc không được trước ngày bắt đầu.',
    path: ['endDate']
  });

const MAX_AI_SCAN_IMAGE_BYTES = 7 * 1024 * 1024;
const DATA_URL_IMAGE_PATTERN = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\r\n]+)$/i;
const RAW_BASE64_PATTERN = /^[A-Za-z0-9+/=\r\n]+$/;

function isValidBase64ImagePayload(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;

  let base64Payload = trimmed;
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(DATA_URL_IMAGE_PATTERN);
    if (!match) return false;
    base64Payload = match[2];
  } else if (!RAW_BASE64_PATTERN.test(trimmed)) {
    return false;
  }

  const normalized = base64Payload.replace(/[\r\n]/g, '');
  if (normalized.length < 4 || normalized.length % 4 !== 0) {
    return false;
  }

  const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((normalized.length * 3) / 4) - padding;
  return decodedBytes > 0 && decodedBytes <= MAX_AI_SCAN_IMAGE_BYTES;
}

const aiScanSchema = z.object({
  image: z.string()
    .trim()
    .min(1, 'Dữ liệu hình ảnh không được để trống.')
    .max(10 * 1024 * 1024, 'Kích thước dữ liệu ảnh vượt quá giới hạn cho phép (tối đa 7MB).')
    .refine(isValidBase64ImagePayload, {
      message: 'Ảnh tải lên phải là chuỗi Base64 hoặc Data URL hợp lệ (JPEG, PNG, WEBP, GIF) và không vượt quá 7MB.'
    }),
  periodFormat: z.enum(['nttu', 'standard', 'direct']).optional().default('standard')
});

module.exports = {
  preferredHours,
  registerSchema,
  loginSchema,
  profileSchema,
  classSchema,
  classUpdateSchema,
  taskSchema,
  taskUpdateSchema,
  scheduleRequestSchema,
  schedulePlanItemSchema,
  scheduleApplySchema,
  workScheduleSchema,
  workScheduleUpdateSchema,
  aiScanSchema
};
