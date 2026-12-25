// A small, editable set of Chinese concepts. User-supplied interests are first-class labels too.
export const dictionary: Record<string, RegExp> = {
  'AI 与人': /^(?=.*(?:\bai\b|人工智能|大模型|机器|智能体|算法|生成式|chatgpt|gpt-?\d|llm|模型|human.ai))(?=.*(?:创意|创造|依赖|替你|选择权|决定|决策|直觉|脑|思考|思维|逻辑|提问|人[类性]|认知|理解|记忆|取代|替代|想象力|伦理|工作岗位|写作|意识|判断|教育|自主|学习能力|哲学|意义|智能边界|creativ|think|cognit|conscious|reasoning|mind|human))/is,
  '认知科学': /认知|人类思维|直觉|决策|独立思辨|判断力|思考|提问|记忆|哲学|批判性|独立判断|自我意识|神经科学|大脑|思维方式|cognit|brain|reasoning|thinking/i,
  '教育': /教学|学校|课程|教育|作业|课堂|学习能力|学生|老师|education|teaching/i,
  '开发工具': /编程|程序员|开发者|开源|代码|程序设计|编译器|推理加速|量化模型|显存|模型部署|人工智能工具|推理速度|软件工程|写程序|github|coding|programming|typescript|python|javascript|rust\b|docker|debug|inference|devtools|sdk\b|api\b/i,
  '数码硬件': /手机|数码|硬件|电脑|芯片|显卡|处理器|cpu|gpu|iphone|android|macbook|hardware/i,
  '创意设计': /设计|海报|创意|创造力|创作|字体|排版|审美|交互|插画|配色|绘画|design|figma|typography/i,
  '摄影': /摄影|相机|胶片|人像|照片|扫街|光影|拍照|拍[摄出]|镜头|单反|快门|街景|黑白照|构图|焦距|街拍|暗房|影展|photograph|camera|analog.film|leica/i,
  '徒步露营': /徒步|露营|爬山|登山|山[里路峰顶]|山野|远足|山海步道|郊游|帐篷|野营|登高|山径|hiking|hike|camping|trekking|mountain/i,
  '旅行': /旅行|自驾|旅游|攻略|游记|度假|民宿|机票|景点|背包客|travel|itinerary|holiday/i,
  '跑步': /跑步|晨跑|夜跑|长跑|马拉松|半马|越野跑|跑[完个了友鞋]|慢跑|配速|marathon|running|jogging/i,
  '运动': /健身|篮球|羽毛球|足球|滑板|骑行|运动|网球|游泳|sports?|fitness|cycling/i,
  '心理': /心理|焦虑|抑郁|情绪|心情|难过|孤独|失眠|童年|难受|崩溃|伤心|感到压力|疲惫|烦心|psycholog|anxiety/i,
  '文学': /读书|本书|书中|书里|篇章|散文|小说|文学|阅读|新书|书单|诗歌|诗集|作家|书评|村上春树|book[s]?\b|literature|novel/i,
  '音乐': /音乐|乐队|现场演出|演唱会|旋律|吉他|钢琴|专辑|唱片|这首歌|单曲|耳机|电音|爵士|编曲|摇滚|乐器|music|concert|jazz|guitar|piano|album/i,
  '咖啡': /咖啡|手冲|拿铁|美式浓缩|冷萃|耶加雪菲|coffee|espresso|latte|cafe\b/i,
  '美食': /美食|餐厅|甜品|火锅|烘焙|面包|小吃|吃饭|探店|烹饪|做菜|吃[面肉鱼]|菜谱|晚餐|寿司|food|recipe|cooking/i,
  '建筑': /建筑|老城|古厝|室内设计|城市规划|博物馆|园林|architecture/i,
  '电影': /电影|纪录片|导演|影评|银幕|影院|片尾|剧情|剧集|cinema|movie|documentary/i,
  '动物': /小猫|小狗|猫咪|狗狗|宠物|猫猫|柴犬|动物|宠物狗|dog[s]?\b|cat[s]?\b/i,
  '植物': /盆栽|园艺|花卉|多肉|植物|鲜花|种花|botany|garden/i,
  '天文': /天文|星系|星空|宇宙|星云|黑洞|流星雨|银河|astronomy|galaxy|universe/i,
}
export function findTopics(text: string, extras: string[] = []) {
  const lower = text.toLowerCase()
  return [
    ...Object.keys(dictionary).filter(label => dictionary[label].test(text)),
    ...new Set(extras.filter(label => !(label in dictionary) && lower.includes(label.toLowerCase()))),
  ]
}
