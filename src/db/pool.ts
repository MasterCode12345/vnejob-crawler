import pg from 'pg';
import { DEMO_DATABASE_NAME, describeDatabaseUrl, requireDemoDatabaseUrl, type AppConfig } from '../config.js';

// Kiểu trả về dễ dùng: bigint/numeric -> number (lương, số năm nằm trong giới hạn an toàn), date -> 'YYYY-MM-DD'.
pg.types.setTypeParser(20, (v) => Number(v)); // int8
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric
pg.types.setTypeParser(1082, (v) => v); // date

/**
 * Tạo pool tới database demo. Từ chối nếu DATABASE_URL không phải vnejob_crawler_demo trên máy local.
 * Kiểm tra kết nối ngay; thông báo lỗi không chứa mật khẩu.
 */
export async function connectDemoDb(config: AppConfig): Promise<pg.Pool> {
  const url = requireDemoDatabaseUrl(config);
  const pool = new pg.Pool({ connectionString: url, max: 4, application_name: 'vnejob-crawler' });
  try {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
    if (rows[0]?.db !== DEMO_DATABASE_NAME) throw new Error(`Đang kết nối nhầm database "${rows[0]?.db}"`);
  } catch (err) {
    await pool.end().catch(() => undefined);
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Không kết nối được PostgreSQL (${describeDatabaseUrl(url)}): ${msg}\n` +
        `Kiểm tra: đã chạy "npm run db:up" chưa, Docker có đang chạy không.`,
    );
  }
  return pool;
}
