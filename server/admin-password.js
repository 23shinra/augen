/** Задаёт вход в /superadmin: npm run admin -- логин пароль. Прежний вход при этом отключается. */
import { sql } from "./db.js";
import { hashPassword } from "./password.js";

const [login, password] = process.argv.slice(2);
if (!login || !password) {
  console.error("npm run admin -- логин пароль");
  process.exit(1);
}
const pass = await hashPassword(password);
sql("DELETE FROM admin_sessions").run();
sql("DELETE FROM admins").run();
sql("INSERT INTO admins (login, pass) VALUES (?, ?)").run(login, pass);
console.log(`Вход в /superadmin: ${login}`);
