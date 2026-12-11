import { z } from 'zod';

export const ColorwaySchema = z.enum(['midnight', 'stone', 'sage', 'sky']);

export function sanitizePlainText(value: string): string {
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const safeText = (minLen: number, maxLen: number, label: string) =>
  z
    .string()
    .transform((v) => sanitizePlainText(v))
    .pipe(
      z
        .string()
        .min(minLen, `${label} must be at least ${minLen} characters.`)
        .max(maxLen, `${label} must be at most ${maxLen} characters.`)
    );

export const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  name: safeText(1, 80, 'Name'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const adminBootstrapSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
  name: safeText(1, 80, 'Admin name'),
});

export const adminPasscodeLoginSchema = z.object({
  passcode: z.string().min(1, 'Passcode is required.').max(128),
});

export const cartLineSchema = z.object({
  productId: z.string().trim().min(1).max(80),
  colorway: ColorwaySchema,
  quantity: z.number().int().min(1).max(10),
});

export const cartUpdateSchema = z.object({
  quantity: z.number().int().min(0).max(10),
});

export const cartDeleteSchema = z.object({
  key: z.string().trim().min(3).max(120).optional(),
  productId: z.string().trim().min(1).max(80).optional(),
  colorway: ColorwaySchema.optional(),
});

export const cartMergeSchema = z.object({
  items: z.array(cartLineSchema).max(30),
});

export const checkoutSchema = z.object({
  fullName: safeText(2, 100, 'Full name'),
  email: z.string().trim().email('Enter a valid email address.').max(120),
  shippingAddress: safeText(5, 220, 'Shipping address'),
  items: z.array(cartLineSchema).min(1, 'Cart cannot be empty.').max(25),
});

export const testWebhookSchema = z.object({
  eventId: z.string().trim().min(3).max(140).optional(),
  type: z.enum(['checkout.session.completed', 'payment_intent.succeeded']),
  orderId: z.string().trim().min(1).max(100),
  sessionId: z.string().trim().min(1).max(140).optional(),
});

export const productsQuerySchema = z.object({
  cursor: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  category: z.string().trim().max(60).optional(),
  global: z.enum(['0', '1']).optional(),
});

export const adminOrdersQuerySchema = z.object({
  status: z.enum(['all', 'pending', 'paid', 'packed', 'shipped', 'delivered', 'refunded']).optional(),
  cursor: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const adminCreateProductSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug/ID must use lowercase letters, numbers, and hyphens.')
    .min(2)
    .max(60),
  name: safeText(2, 80, 'Product name'),
  collectionTag: z.enum([
    'Everyday Audio',
    'Premium Sound',
    'Noise Cancelling',
    'Wireless Freedom',
  ]),
  oneLiner: safeText(5, 180, 'One-liner'),
  price: z.number().finite().positive().max(10000).optional(),
  wasPrice: z.number().finite().positive().max(10000).nullable().optional(),
  basePriceCents: z.number().int().positive().max(1_000_000).optional(),
  salePriceCents: z.number().int().positive().max(1_000_000).nullable().optional(),
  batteryHours: safeText(1, 40, 'Battery spec').default('38 hours'),
  ancSpec: safeText(1, 40, 'ANC spec').default('Adaptive -40 dB'),
  weightGrams: safeText(1, 30, 'Weight spec').default('245 g'),
  driverSpec: safeText(1, 50, 'Driver spec').default('40mm dynamic'),
  quickSpecs: z
    .tuple([
      safeText(2, 100, 'Quick spec 1'),
      safeText(2, 100, 'Quick spec 2'),
      safeText(2, 100, 'Quick spec 3'),
    ])
    .optional(),
  variantStyle: z.enum(['over-ear', 'studio', 'slim', 'open-back']).default('over-ear'),
  initialStock: z.number().int().min(0).max(1000).default(10),
});

export const adminUpdateProductSchema = z.object({
  name: safeText(2, 80, 'Product name').optional(),
  oneLiner: safeText(5, 180, 'One-liner').optional(),
  price: z.number().finite().positive().max(10000).optional(),
  wasPrice: z.number().finite().positive().max(10000).nullable().optional(),
  basePriceCents: z.number().int().positive().max(1_000_000).optional(),
  salePriceCents: z.number().int().positive().max(1_000_000).nullable().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const adminUpdateStockSchema = z.object({
  stock: z.number().int().min(0).max(5000),
});

export const adminInventoryPatchSchema = z.object({
  variantId: z.string().trim().min(1).max(120).optional(),
  stock: z.number().int().min(0).max(5000).optional(),
  updates: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(120),
        stock: z.number().int().min(0).max(5000),
      })
    )
    .min(1)
    .max(50)
    .optional(),
});

export const OrderStatusSchema = z.enum([
  'pending',
  'paid',
  'packed',
  'shipped',
  'delivered',
  'refunded',
]);

export const adminUpdateOrderSchema = z.object({
  status: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .transform((v) => (v === 'cancelled' ? 'refunded' : v))
    .pipe(OrderStatusSchema),
});

export const DemoOrderStatusSchema = z.enum([
  'paid',
  'packed',
  'shipped',
  'delivered',
  'refunded',
]);

export const demoCreateProductSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug must use lowercase letters, numbers, and hyphens.')
    .min(2)
    .max(55)
    .optional(),
  name: safeText(2, 80, 'Product name'),
  collectionTag: z.enum([
    'Everyday Audio',
    'Premium Sound',
    'Noise Cancelling',
    'Wireless Freedom',
  ]),
  oneLiner: safeText(5, 180, 'Short description'),
  price: z.number().finite().positive('Price must be greater than $0.').max(10000),
  wasPrice: z.number().finite().positive().max(10000).nullable().optional(),
  batteryHours: safeText(1, 40, 'Battery spec').default('38 hours'),
  ancSpec: safeText(1, 40, 'ANC spec').default('Adaptive -40 dB'),
  weightGrams: safeText(1, 30, 'Weight spec').default('245 g'),
  driverSpec: safeText(1, 50, 'Driver spec').default('40mm dynamic'),
  quickSpecs: z
    .tuple([
      safeText(2, 100, 'Quick spec 1'),
      safeText(2, 100, 'Quick spec 2'),
      safeText(2, 100, 'Quick spec 3'),
    ])
    .optional(),
  variantStyle: z.enum(['over-ear', 'studio', 'slim', 'open-back']).default('over-ear'),
  defaultColorway: ColorwaySchema.default('midnight'),
  initialStock: z.number().int().min(0).max(1000).default(12),
});

export const demoUpdateProductSchema = z.object({
  name: safeText(2, 80, 'Product name').optional(),
  collectionTag: z
    .enum(['Everyday Audio', 'Premium Sound', 'Noise Cancelling', 'Wireless Freedom'])
    .optional(),
  oneLiner: safeText(5, 180, 'Short description').optional(),
  price: z.number().finite().positive().max(10000).optional(),
  wasPrice: z.number().finite().positive().max(10000).nullable().optional(),
  variantStyle: z.enum(['over-ear', 'studio', 'slim', 'open-back']).optional(),
  defaultColorway: ColorwaySchema.optional(),
  batteryHours: safeText(1, 40, 'Battery spec').optional(),
  ancSpec: safeText(1, 40, 'ANC spec').optional(),
  weightGrams: safeText(1, 30, 'Weight spec').optional(),
  driverSpec: safeText(1, 50, 'Driver spec').optional(),
  archived: z.boolean().optional(),
});

export const demoBulkStockSchema = z.object({
  updates: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(120),
        stock: z.number().int().min(0).max(5000),
      })
    )
    .min(1, 'Select at least one variant to update.')
    .max(50),
});

export const demoOrderStatusUpdateSchema = z.object({
  status: DemoOrderStatusSchema,
});

export const demoSimulateOrderSchema = z.object({
  productId: z.string().trim().min(1).max(80).optional(),
  colorway: ColorwaySchema.optional(),
  quantity: z.number().int().min(1).max(3).default(1),
});

export function zodFieldErrors(issues: z.ZodIssue[]): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!fields[key]) fields[key] = [];
    fields[key].push(issue.message);
  }
  return fields;
}
