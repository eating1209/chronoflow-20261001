# 时纪流 · ChronoFlow

时纪流（ChronoFlow）项目：React Native 移动端、React 管理后台和 FastAPI 后端。

## 项目结构

- `app/backend/`：FastAPI + PostgreSQL API。
- `app/frontend/mobile/`：Expo React Native App。
- `app/frontend/admin/`：React + Vite 管理后台。
- `PRD.md`：产品需求文档。

## 数据库

后端默认连接 PostgreSQL（本地端口 5433）。可通过 `DATABASE_URL` 配置数据库，详见后端 README。

## 本地开发

详见各子目录 README。根目录和源码目录中的 `.env` 文件均不纳入版本控制。后端使用本地配置的阿里云短信服务；地图选点使用本地 Expo 环境配置中的高德地图 JS Key。开发验证码仅在未配置短信服务时可用。管理后台使用独立管理员账号，创建方式见后端 README。
