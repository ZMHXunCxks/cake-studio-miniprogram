// 商品目录与奶油配色：商城、局内调用、评分都从这里读，避免各处写死
const CREAM_COLORS = [
  { key: 'white', name: '原味白', value: 0xfff6e8, css: '#fff6e8' },
  { key: 'pink', name: '草莓粉', value: 0xffc9d4, css: '#ffc9d4' },
  { key: 'yellow', name: '柠檬黄', value: 0xffe9a8, css: '#ffe9a8' },
  { key: 'blue', name: '海盐蓝', value: 0xbfdcf5, css: '#bfdcf5' }
]

const CATALOG = [
  { key: 'chocolate', name: '巧克力碎', cat: 'filling', price: 80, desc: '切碎的黑巧克力，每次撒一小撮' },
  { key: 'jam', name: '草莓果酱', cat: 'filling', price: 90, desc: '带果粒的草莓酱' },
  { key: 'kiwi', name: '奇异果', cat: 'filling', price: 80, desc: '切成圆片，果肉里有一圈黑籽' },
  { key: 'banana', name: '香蕉片', cat: 'filling', price: 60, desc: '奶黄色的香蕉圆片' },
  { key: 'peach', name: '蜜桃果肉', cat: 'filling', price: 100, desc: '带粉红果皮的蜜桃小块' },
  { key: 'pineapple', name: '菠萝果肉', cat: 'filling', price: 70, desc: '金黄果肉，带自然的纤维切面' },
  { key: 'cookie', name: '可可饼干碎', cat: 'filling', price: 90, desc: '深可可酥饼与奶白夹心的脆碎' },
  { key: 'pudding', name: '香草布丁', cat: 'filling', price: 120, desc: '圆润柔滑的布丁块，带淡淡焦糖光泽' },
  { key: 'oreo', name: '奥利奥碎', cat: 'filling', price: 100, desc: '黑可可饼干碎块，断面夹着奶白糖霜' },
  { key: 'marshmallow', name: '棉花糖', cat: 'filling', price: 80, desc: '奶白与淡粉色的小圆柱，柔软蓬松' },
  { key: 'coconut', name: '椰蓉', cat: 'filling', price: 70, desc: '细长的奶白椰丝，每次撒一小撮' },
  { key: 'matcha', name: '抹茶粉', cat: 'filling', price: 100, desc: '细磨茶绿色粉末，撒成松软小堆' },
  { key: 'cranberry', name: '蔓越莓干', cat: 'filling', price: 100, desc: '酒红色果干，带自然皱褶与切口' },
  { key: 'cheese', name: '芝士酱块', cat: 'filling', price: 120, desc: '淡奶黄色的小方块，边角圆润柔滑' },
  { key: 'figure', name: '小熊糖偶', cat: 'deco', price: 180, desc: '圆耳朵和小领结，棕色翻糖小熊' },
  { key: 'plaque', name: '生日插牌', cat: 'deco', price: 120, desc: '带「生日快乐」字样的爱心插牌' },
  { key: 'nailong', name: '橘子精灵', cat: 'deco', price: 300, desc: '戴叶帽、穿杏仁糖鞋的橘子精灵' },
  { key: 'bunny', name: '棉花兔糖偶', cat: 'deco', price: 220, desc: '长耳朵、粉脸颊，奶白色翻糖小兔' },
  { key: 'cat', name: '柠檬布偶糖偶', cat: 'deco', price: 260, desc: '蓝眼睛和巧克力色耳朵，奶白色翻糖做的身子' },
  { key: 'panda', name: '熊猫糖偶', cat: 'deco', price: 240, desc: '黑白圆滚滚，抱着一片糖竹叶' },
  { key: 'heartPick', name: '爱心巧克力插牌', cat: 'deco', price: 100, desc: '莓红爱心和白巧克力边饰' },
  { key: 'starPick', name: '星星糖片插牌', cat: 'deco', price: 100, desc: '一颗金黄星星，插在奶油花旁' },
  { key: 'rainbow', name: '彩虹糖饰', cat: 'deco', price: 200, desc: '糖果色彩虹和两朵奶油云' },
  { key: 'flower', name: '雏菊糖花', cat: 'deco', price: 120, desc: '奶白花瓣配金黄花心的立体糖花' },
  { key: 'macaron', name: '粉莓马卡龙', cat: 'deco', price: 160, desc: '两片酥壳夹着奶油的小点心' },
  { key: 'bow', name: '蝴蝶结糖饰', cat: 'deco', price: 140, desc: '柔软缎带造型，草莓粉翻糖蝴蝶结' },
  { key: 'wallArt', name: '烘焙小画', cat: 'env', price: 240, desc: '挂在后墙中央的空白处' },
  { key: 'catCloseArt', name: '蓝眸猫咪挂画', cat: 'env', price: 280, desc: '柠檬的正面肖像', image: '/images/shop/cat-close.jpg' },
  { key: 'catLoungeArt', name: '侧颜挂画', cat: 'env', price: 280, desc: '柠檬侧过脸，静静等着第一单', image: '/images/shop/cat-lounge.jpg' },
  { key: 'catPhoto1Art', name: '背影挂画', cat: 'env', price: 280, desc: '白围脖和一条蓬松的大尾巴', image: '/images/shop/cat-photo-1.jpg' },
  { key: 'catPhoto2Art', name: '草莓蛋糕挂画', cat: 'env', price: 280, desc: '柠檬和招牌草莓蛋糕', image: '/images/shop/cat-photo-2.jpg' },
  { key: 'catPhoto3Art', name: '门店挂画', cat: 'env', price: 280, desc: '柠檬在橱窗后等你', image: '/images/shop/cat-photo-3.jpg' },
  { key: 'bunting', name: '三角彩旗', cat: 'env', price: 200, desc: '挂在两侧置物架上方的彩色旗串' },
  { key: 'cabinet', name: '双门冰箱', cat: 'env', price: 1800, desc: '奶油白双门冰箱，上层冷冻，下层冷藏' }
].map(item => ({ ...item, image: item.image || (item.cat === 'env' ? '/images/shop/' : '/store-images/') + item.key + '.jpg' }))

const BASE_FRUITS = [
  { key: 'strawberry', name: '草莓' },
  { key: 'mango', name: '芒果' },
  { key: 'blueberry', name: '蓝莓' }
]

function ownedItems(save, category) {
  const owned = Array.isArray(save.owned) ? save.owned : []
  return CATALOG.filter(item => item.cat === category && (category === 'filling' ? stockCount(save, item.key) > 0 : owned.includes(item.key)))
}

function stockCount(save, key) {
  const quantity = save.inventory?.[key]
  if (quantity !== undefined) return Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0
  return (save.owned || []).includes(key) ? 2 : 0
}

function fillingItems(save) {
  return BASE_FRUITS.concat(ownedItems(save, 'filling'))
}

const WISH_INKS = [
  { key: 'auto', name: '自动' },
  { key: 'ivory', name: '奶油白', css: '#fff2cf' },
  { key: 'cocoa', name: '可可棕', css: '#49271e' },
  { key: 'black', name: '黑色', css: '#171717' },
  { key: 'berry', name: '莓果红', css: '#a73056' },
  { key: 'lightBlue', name: '淡蓝色', css: '#add8ef' },
  { key: 'forest', name: '松叶绿', css: '#2b6751' }
]

const WISH_BOARDS = [
  { key: 'cocoa', name: '黑巧', css: '#784633', bottom: '#38201a', trim: '#c28d61', edge: '#513021', ink: '#fff2cf' },
  { key: 'ivory', name: '白巧', css: '#fff0d4', bottom: '#dec08f', trim: '#aa7952', edge: '#b48458', ink: '#49271e' },
  { key: 'berry', name: '莓粉', css: '#e78a9a', bottom: '#a64e66', trim: '#ffe0cb', edge: '#8b3b58', ink: '#fff2cf' },
  { key: 'matcha', name: '抹茶', css: '#85a16b', bottom: '#456342', trim: '#e4d6a5', edge: '#394e33', ink: '#fff2cf' }
]

const CAT_NAMES = { filling: '夹心材料', deco: '蛋糕装饰', env: '店铺布置' }

function getItem(key) {
  return CATALOG.find((i) => i.key === key)
}

module.exports = { CATALOG, BASE_FRUITS, CREAM_COLORS, CAT_NAMES, WISH_INKS, WISH_BOARDS, ownedItems, fillingItems, getItem, stockCount }
