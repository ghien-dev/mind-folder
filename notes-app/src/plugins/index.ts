import { registerPlugin } from './registry'
import { markdownPlugin } from './markdown'
import { kanbanPlugin } from './kanban'
import { mindmapPlugin } from './mindmap'
import { flowmapPlugin } from './flowmap'
import { documentPlugin } from './document'

// Đăng ký các plugin có sẵn. Thêm loại note mới = viết plugin mới + đăng ký ở đây.
registerPlugin(markdownPlugin)
registerPlugin(kanbanPlugin)
registerPlugin(mindmapPlugin)
registerPlugin(flowmapPlugin)
registerPlugin(documentPlugin)
