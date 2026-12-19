const fs = require('fs');
const path = require('path');

function readConfiguredPassword() {
  const envFile = path.resolve(__dirname, '../.env');
  try {
    const contents = fs.readFileSync(envFile, 'utf8');
    const match = contents.match(/^\s*ADMIN_INITIAL_PASSWORD\s*=\s*(.*?)\s*$/m);
    if (match?.[1]) return match[1].replace(/^(['"])(.*)\1$/, '$2');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const passwordFile = path.resolve(__dirname, '../backend/data/initial-admin-password.txt');
  try {
    return fs.readFileSync(passwordFile, 'utf8').match(/^password=(.+)$/m)?.[1];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  return '';
}

const password = process.env.ADMIN_INITIAL_PASSWORD?.trim() || readConfiguredPassword();
if (!password) {
  throw new Error('请设置 ADMIN_INITIAL_PASSWORD，或保留首次启动生成的管理员凭据文件后再运行回归脚本。');
}

module.exports = password;
