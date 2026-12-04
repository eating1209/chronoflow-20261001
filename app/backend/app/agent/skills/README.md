# 后端统一管理的 Skills

将每个 Skill 放在独立子目录中，并命名为 `SKILL.md`，例如：

```text
skills/
└── calendar-helper/
    └── SKILL.md
```

文件开头需要包含 `name` 和 `description` 的 YAML frontmatter。纪灵会自动发现该目录下的 Skills；用户端不能上传、启用或修改它们。也可通过 `AGENT_SKILLS_DIR` 指定其他目录。
