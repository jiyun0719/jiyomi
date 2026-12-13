// 상품 · 브랜드 · 부스 · 꾸미기/CCTV 배치 데이터 (백화점 4대 카테고리)
import * as THREE from 'three';
import { productAtlas, wrapCanvas, productLabelCanvas, textureFrom } from './textures.js';
import { L } from './layout.js';

const P = (id, brand, name, short, sub, tag, price, cost, qty, color, accent, kind, art, w, h, d, badge = null) => ({
  id, brand, name, short, sub, tag, price, cost, qty, color, accent, kind, art,
  size: [w, h, d], badge, deptName: '',
});

export const PRODUCTS = [
  /* ── 뷰티 ── */
  P('handcream', 'lumiere', '수분 핸드크림', '핸드크림', '시어버터 · 75ml', '뷰티', 2800, 1500, 12, '#efe6d8', '#b08d57', 'tube', 'tube', 0.055, 0.17, 0.055),
  P('lipbalm', 'lumiere', '벨벳 립밤', '립밤', '로즈 우드 · 4g', '뷰티', 1200, 600, 12, '#7c3a45', '#e8c98a', 'smallbox', 'smallbox', 0.06, 0.075, 0.02),
  P('perfume', 'lumiere', '오 드 퍼퓸', '미니향수', 'Fig & Neroli · 30ml', '향수', 5500, 3000, 6, '#f0e2c4', '#a8842f', 'flacon', 'flacon', 0.075, 0.13, 0.06, 'BEST'),
  P('haircare', 'botanic', '실크 헤어 오일', '헤어오일', '아르간 · 100ml', '헤어케어', 12000, 6800, 6, '#d9c39a', '#8a6a3a', 'haircare', 'haircare', 0.06, 0.19, 0.06),
  P('bodymist', 'botanic', '시트러스 바디 미스트', '바디미스트', '상쾌한 시트러스 · 200ml', '바디케어', 14000, 7800, 6, '#e8e2c8', '#7a8a3a', 'bodymist', 'bodymist', 0.065, 0.2, 0.065),
  P('cushion', 'chic', '글로우 쿠션', '쿠션', 'SPF50 · 본품+리필', '색조', 32000, 18500, 4, '#e4cfc4', '#b08d57', 'makeup', 'makeup', 0.09, 0.03, 0.09, 'HIT'),
  P('lipstick', 'chic', '매트 립스틱', '립스틱', '로지 브릭 · 3.5g', '색조', 21000, 11500, 6, '#8a2a34', '#e8c98a', 'lipstick', 'lipstick', 0.035, 0.09, 0.035),

  /* ── 패션 · 잡화 ── */
  P('coat', 'atelier', '트렌치 코트', '트렌치코트', '코튼 개버딘 · 카멜', '여성복', 98000, 58000, 2, '#c4a882', '#6a4a2a', 'garment', 'garment', 0.34, 0.62, 0.12, 'NEW'),
  P('dress', 'atelier', '니트 원피스', '니트원피스', '울 70% · 차콜', '여성복', 76000, 44000, 2, '#4a4a52', '#c9a45c', 'garment', 'garment', 0.30, 0.58, 0.1),
  P('scarf', 'atelier', '캐시미어 머플러', '머플러', '100% 캐시미어 · 오트밀', '액세서리', 14000, 8000, 6, '#c4ab86', '#7a5a34', 'fold', 'fold', 0.26, 0.09, 0.16),
  P('suit', 'maisonH', '테일러드 수트', '수트', '울 슈퍼120s · 네이비', '남성복', 165000, 98000, 2, '#2b3444', '#c9a45c', 'garment', 'garment', 0.34, 0.6, 0.12, 'PREMIUM'),
  P('shoulderbag', 'maisonH', '마들렌 숄더백', '숄더백', '해외 명품 · 카프스킨', '명품 가방', 320000, 198000, 2, '#2a2620', '#c9a45c', 'bag', 'bag', 0.30, 0.24, 0.13),
  P('loafers', 'maisonH', '레더 로퍼', '로퍼', '이탈리안 레더 · 블랙', '신발', 59000, 34000, 3, '#1f1f22', '#8a6a3a', 'shoe', 'shoe', 0.26, 0.09, 0.1),
  P('bag', 'ode', '가죽 토트백', '토트백', '소가죽 · 카멜', '가방', 24000, 14000, 4, '#8a5a34', '#e8c98a', 'bag', 'bag', 0.3, 0.24, 0.12),
  P('heels', 'ode', '스트랩 힐', '스트랩힐', '스웨이드 · 7cm', '신발', 45000, 26000, 3, '#5a3a3e', '#c9a45c', 'shoe', 'shoe', 0.24, 0.13, 0.09),
  P('necklace', 'ode', '골드 체인 목걸이', '목걸이', '14K 도금 · 주얼리', '주얼리', 68000, 39000, 3, '#c9a45c', '#f0dda8', 'jewel', 'jewel', 0.14, 0.14, 0.06, 'GIFT'),
  P('denim', 'urban', '워싱 데님 재킷', '데님재킷', '오버핏 · 인디고', '진·캐주얼', 39000, 22500, 3, '#3a4a6a', '#c9a45c', 'garment', 'garment', 0.32, 0.56, 0.1),
  P('sneakers', 'urban', '클래식 스니커즈', '스니커즈', '화이트 레더', '스포츠·레저', 32000, 18500, 4, '#eceae4', '#2a2a2e', 'shoe', 'shoe', 0.27, 0.1, 0.1),
  P('duffel', 'urban', '스포츠 더플백', '더플백', '나일론 · 35L', '스포츠·레저', 28000, 16000, 4, '#2a3038', '#c9a45c', 'bag', 'bag', 0.32, 0.2, 0.16),
  P('kidsshoe', 'urban', '키즈 스니커즈', '키즈슈즈', '초등 · 210mm', '키즈', 18000, 10500, 6, '#e8b8b0', '#5a6a8a', 'shoe', 'shoe', 0.2, 0.08, 0.075),

  /* ── 식품 · 푸드코트 ── */
  P('americano', 'cafe', '시그니처 아메리카노', '아메리카노', 'ICED · 473ml', '커피', 3800, 1300, 12, '#f2e9da', '#4a3524', 'cup', 'cup', 0.085, 0.16, 0.085),
  P('croissant', 'cafe', '버터 크루아상', '크루아상', '매일 아침 구움', '베이커리', 4200, 1600, 12, '#e0b070', '#8a5a2a', 'pastry', 'pastry', 0.16, 0.07, 0.10, '오늘구움'),
  P('cake', 'cafe', '딸기 생크림 케이크', '케이크', '홀케이크 · 1호', '디저트', 26000, 14000, 4, '#f7e6e6', '#c4442f', 'cake', 'cake', 0.18, 0.13, 0.18),
  P('pasta', 'trattoria', '트러플 파스타', '파스타', '생면 · 블랙 트러플', '양식', 11000, 4500, 8, '#f4efe2', '#7c6a3a', 'plate', 'plate', 0.24, 0.06, 0.24),
  P('risotto', 'trattoria', '버섯 리조또', '리조또', '포르치니 · 파르미지아노', '양식', 13000, 5200, 8, '#efe6d2', '#8a6a3a', 'plate', 'plate', 0.24, 0.06, 0.24),
  P('fruit_set', 'greenmarket', '프리미엄 과일 세트', '과일세트', '샤인머스캣 · 애플망고', '신선식품', 42000, 26000, 4, '#e8d9b0', '#5a7a3a', 'crate', 'crate', 0.34, 0.14, 0.26, 'FRESH'),
  P('hanwoo', 'greenmarket', '1++ 한우 등심', '한우등심', '냉장 · 500g', '정육', 68000, 45000, 3, '#8a2a2a', '#e8c98a', 'meat', 'meat', 0.26, 0.06, 0.18),
  P('veggie_box', 'greenmarket', '유기농 채소 박스', '채소박스', '제철 채소 · 8종', '신선식품', 19000, 11000, 5, '#c8d4a8', '#4a6a2a', 'crate', 'crate', 0.32, 0.14, 0.24),
  P('gift_set', 'maisongift', '명절 프리미엄 세트', '선물세트', '한우 · 굴비 · 과일', '선물세트', 185000, 120000, 2, '#6a1f24', '#c9a45c', 'gift', 'gift', 0.34, 0.22, 0.3, 'GIFT'),
  P('wine', 'maisongift', '레드 와인 2병 세트', '와인세트', '카베르네 · 750ml×2', '주류·선물', 89000, 55000, 3, '#3a1a1e', '#c9a45c', 'wine', 'wine', 0.08, 0.3, 0.08),
  P('tea_set', 'maisongift', '프리미엄 티 세트', '티세트', '6종 티 · 티팟', '선물세트', 54000, 32000, 3, '#e8dcc4', '#7a5a34', 'smallbox', 'smallbox', 0.26, 0.18, 0.12),

  /* ── 2F 가전 · 가구 · 리빙 ── */
  P('lamp', 'maisonL', '테이블 램프', '램프', '브라스 · 린넨 쉐이드', '조명', 32000, 18000, 4, '#2c2a26', '#c9a45c', 'lamp', 'lamp', 0.22, 0.44, 0.22),
  P('candle', 'maisonL', '시그니처 캔들', '캔들', 'Amber Woods · 220g', '홈프래그런스', 18000, 9500, 6, '#e8dcc4', '#a8842f', 'candle', 'candle', 0.10, 0.13, 0.10),
  P('diffuser', 'maisonL', '리드 디퓨저', '디퓨저', 'White Tea · 200ml', '홈프래그런스', 26000, 14500, 4, '#e4ddc8', '#8a7a5a', 'diffuser', 'diffuser', 0.09, 0.18, 0.09),
  P('vase', 'terra', '세라믹 화병', '화병', '핸드메이드 · 오프화이트', '오브제', 22000, 12000, 4, '#dcd3c2', '#8a7a5a', 'vase', 'vase', 0.16, 0.30, 0.16),
  P('throw', 'terra', '울 담요', '담요', '메리노 울 · 그레이', '패브릭', 38000, 22000, 4, '#8b8d92', '#4a4c52', 'throw', 'throw', 0.34, 0.12, 0.26),
  P('rug', 'terra', '핸드터프티드 러그', '러그', '울 100% · 120×80', '패브릭', 78000, 46000, 3, '#b0a08a', '#6a5a4a', 'rug', 'rug', 0.3, 0.16, 0.12),
  P('tv', 'techno', '65인치 QLED TV', 'TV', '4K · 스마트 TV', '생활가전', 1890000, 1250000, 1, '#15171a', '#8fb6d8', 'tv', 'tv', 0.62, 0.38, 0.05, 'BEST'),
  P('fridge', 'techno', '양문형 냉장고', '냉장고', '870L · 4도어', '생활가전', 2490000, 1680000, 1, '#e8e8e4', '#2a2a2e', 'fridge', 'fridge', 0.36, 0.62, 0.3),
  P('washer', 'techno', '드럼 세탁기', '세탁기', '25kg · 건조 겸용', '생활가전', 1450000, 950000, 1, '#e4e4e0', '#3a3a40', 'washer', 'washer', 0.34, 0.46, 0.34),
  P('purifier', 'techno', '공기청정기', '공기청정기', '30평형 · 헤파필터', '생활가전', 690000, 430000, 2, '#ecece8', '#7a9ab8', 'purifier', 'purifier', 0.16, 0.52, 0.16),
  P('sofa', 'form', '3인 리클라이너 소파', '소파', '이탈리안 레더 · 샌드', '가구', 1280000, 820000, 1, '#c4ae90', '#6a4a2a', 'sofa', 'sofa', 0.5, 0.3, 0.3),
  P('dtable', 'form', '원목 다이닝 테이블', '테이블', '오크 · 4인', '가구', 890000, 560000, 1, '#8a6a44', '#4a3524', 'dtable', 'dtable', 0.55, 0.28, 0.34),
  P('bedding', 'form', '프리미엄 침구 세트', '침구세트', '이집트 코튼 · 퀸', '침구', 320000, 195000, 2, '#e8e4dc', '#a8a49a', 'throw', 'bedding', 0.4, 0.16, 0.3),
  P('pot_set', 'kitchen', '스테인리스 냄비 3종', '냄비세트', '인덕션 · 3중 바닥', '주방용품', 189000, 115000, 2, '#c8ccd0', '#5a5a60', 'pot', 'pot', 0.26, 0.2, 0.26),
  P('tableware', 'kitchen', '본차이나 6인 식기', '식기세트', '화이트 · 24피스', '주방용품', 149000, 92000, 2, '#f4f2ec', '#c9a45c', 'tableware', 'tableware', 0.3, 0.12, 0.3),
];

export const BY_ID = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
PRODUCTS.forEach((p) => { p.boxPrice = Math.round(p.cost * p.qty); });

export const BRANDS = [
  { id: 'lumiere', name: 'LUMIÈRE', kor: '루미에르', zone: 'starter', pt: 0, desc: '스킨케어 · 프래그런스', color: '#b08d57', products: ['handcream', 'lipbalm', 'perfume'] },
  { id: 'botanic', name: 'BOTANIC LAB', kor: '보타닉 랩', zone: 'starter', pt: 10, desc: '헤어 · 바디 케어', color: '#7a8a3a', products: ['haircare', 'bodymist'] },
  { id: 'chic', name: 'CHIC ATELIER', kor: '시크 아틀리에', zone: 'starter', pt: 18, desc: '기능성 색조 화장품', color: '#b05a68', products: ['cushion', 'lipstick'] },

  { id: 'atelier', name: 'ATELIER SEOUL', kor: '아틀리에 서울', zone: 'fashion', pt: 15, desc: '여성복 · 아우터', color: '#8a5a34', products: ['coat', 'dress', 'scarf'] },
  { id: 'maisonH', name: 'MAISON H', kor: '메종 에이치', zone: 'fashion', pt: 35, desc: '남성복 · 해외 명품', color: '#2b3444', products: ['suit', 'shoulderbag', 'loafers'] },
  { id: 'ode', name: 'ODE', kor: '오드', zone: 'fashion', pt: 20, desc: '가방 · 신발 · 주얼리', color: '#3a2a20', products: ['bag', 'heels', 'necklace'] },
  { id: 'urban', name: 'URBAN LINE', kor: '어반 라인', zone: 'fashion', pt: 22, desc: '진·캐주얼 · 스포츠 · 키즈', color: '#3a4a6a', products: ['denim', 'sneakers', 'duffel', 'kidsshoe'] },

  { id: 'cafe', name: 'CAFÉ NOIR', kor: '카페 누아르', zone: 'food', pt: 12, desc: '스페셜티 커피 · 디저트', color: '#4a3524', products: ['americano', 'croissant', 'cake'] },
  { id: 'trattoria', name: 'TRATTORIA 9', kor: '트라토리아 나인', zone: 'food', pt: 25, desc: '생면 파스타 · 양식', color: '#7c6a3a', products: ['pasta', 'risotto'] },
  { id: 'greenmarket', name: 'GREEN MARKET', kor: '그린 마켓', zone: 'food', pt: 28, desc: '신선식품 · 정육', color: '#4a6a2a', products: ['fruit_set', 'hanwoo', 'veggie_box'] },
  { id: 'maisongift', name: 'MAISON GIFT', kor: '메종 기프트', zone: 'food', pt: 32, desc: '명절 · 프리미엄 선물세트', color: '#6a1f24', products: ['gift_set', 'wine', 'tea_set'] },

  { id: 'maisonL', name: 'MAISON DE LUMIÈRE', kor: '메종 드 루미에르', zone: 'floor2', pt: 30, desc: '조명 · 홈프래그런스', color: '#a8842f', products: ['lamp', 'candle', 'diffuser'] },
  { id: 'terra', name: 'TERRA', kor: '테라', zone: 'floor2', pt: 22, desc: '세라믹 · 패브릭 오브제', color: '#8a7a5a', products: ['vase', 'throw', 'rug'] },
  { id: 'techno', name: 'TECHNO', kor: '테크노', zone: 'floor2', pt: 45, desc: '생활가전 · TV · 냉장고', color: '#3a3a40', products: ['tv', 'fridge', 'washer', 'purifier'] },
  { id: 'form', name: 'FORM', kor: '폼', zone: 'floor2', pt: 38, desc: '가구 · 침구', color: '#6a4a2a', products: ['sofa', 'dtable', 'bedding'] },
  { id: 'kitchen', name: 'KITCHEN LAB', kor: '키친 랩', zone: 'floor2', pt: 26, desc: '주방용품 · 테이블웨어', color: '#5a5a60', products: ['pot_set', 'tableware'] },
];
export const BRAND_BY_ID = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
const DEPT = { starter: 'BEAUTY', fashion: 'FASHION', food: 'F&B', floor2: 'LIVING' };
PRODUCTS.forEach((p) => {
  const b = BRAND_BY_ID[p.brand];
  p.brandName = b.name;
  p.dept = b.zone;
  p.deptName = DEPT[b.zone];
});

/* 부스 배치: face = 손님이 서는 쪽(정면) */
export const BOOTHS = [
  // 1F 스타터 뷰티 코너
  { id: 'bo_lum1', brand: 'lumiere', kind: 'beauty', x: -10.2, z: 2.55, face: 'S', w: 3.0, d: 0.95,
    levels: [{ pid: 'handcream', y: 1.00, slots: 6 }, { pid: 'lipbalm', y: 1.44, slots: 6 }] },
  { id: 'bo_lum2', brand: 'lumiere', kind: 'beauty', x: -5.6, z: 2.55, face: 'S', w: 3.0, d: 0.95,
    levels: [{ pid: 'perfume', y: 1.00, slots: 6 }, { pid: 'handcream', y: 1.60, slots: 4 }] },
  { id: 'bo_botan', brand: 'botanic', kind: 'beauty', x: -12.15, z: 5.2, face: 'E', w: 2.1, d: 0.9,
    levels: [{ pid: 'haircare', y: 1.00, slots: 5 }, { pid: 'bodymist', y: 1.48, slots: 5 }] },
  { id: 'bo_chic', brand: 'chic', kind: 'beauty', x: -12.15, z: 7.4, face: 'E', w: 2.1, d: 0.9,
    levels: [{ pid: 'cushion', y: 1.00, slots: 5 }, { pid: 'lipstick', y: 1.48, slots: 5 }] },

  // 1F 패션관 (동쪽 벽면 부티크 + 중앙 쇼케이스)
  { id: 'bo_atelier', brand: 'atelier', kind: 'fashion', x: 8.05, z: 2.9, face: 'W', w: 2.4, d: 1.0,
    levels: [{ pid: 'coat', y: 1.05, slots: 3 }, { pid: 'dress', y: 1.78, slots: 3 }, { pid: 'scarf', y: 2.48, slots: 4 }] },
  { id: 'bo_maisonH', brand: 'maisonH', kind: 'fashion', x: 8.05, z: 5.4, face: 'W', w: 2.4, d: 1.0,
    levels: [{ pid: 'suit', y: 1.05, slots: 3 }, { pid: 'shoulderbag', y: 1.78, slots: 3 }, { pid: 'loafers', y: 2.48, slots: 3 }] },
  { id: 'bo_ode', brand: 'ode', kind: 'fashion', x: 8.05, z: 7.9, face: 'W', w: 2.4, d: 1.0,
    levels: [{ pid: 'bag', y: 1.05, slots: 4 }, { pid: 'heels', y: 1.78, slots: 4 }, { pid: 'necklace', y: 2.48, slots: 3 }] },
  { id: 'bo_urban1', brand: 'urban', kind: 'fashion', x: 2.2, z: 8.35, face: 'N', w: 2.6, d: 1.0,
    levels: [{ pid: 'denim', y: 1.18, slots: 3 }, { pid: 'sneakers', y: 1.9, slots: 4 }] },
  { id: 'bo_urban2', brand: 'urban', kind: 'fashion', x: 5.4, z: 8.35, face: 'N', w: 2.6, d: 1.0,
    levels: [{ pid: 'duffel', y: 1.18, slots: 4 }, { pid: 'kidsshoe', y: 1.9, slots: 4 }] },

  // 1F 푸드코트 (북쪽 카운터)
  { id: 'bo_cafe', brand: 'cafe', kind: 'food', x: -9.6, z: -13.1, face: 'S', w: 4.2, d: 1.1,
    levels: [{ pid: 'americano', y: 1.12, slots: 6 }, { pid: 'croissant', y: 1.44, slots: 6 }, { pid: 'cake', y: 1.68, slots: 3 }] },
  { id: 'bo_trat', brand: 'trattoria', kind: 'food', x: -5.0, z: -13.1, face: 'S', w: 3.4, d: 1.1,
    levels: [{ pid: 'pasta', y: 1.12, slots: 5 }, { pid: 'risotto', y: 1.44, slots: 5 }] },
  { id: 'bo_green', brand: 'greenmarket', kind: 'food', x: 0.4, z: -13.1, face: 'S', w: 4.2, d: 1.1,
    levels: [{ pid: 'fruit_set', y: 1.12, slots: 3 }, { pid: 'hanwoo', y: 1.44, slots: 3 }, { pid: 'veggie_box', y: 1.68, slots: 3 }] },
  { id: 'bo_gift', brand: 'maisongift', kind: 'food', x: 5.4, z: -13.1, face: 'S', w: 4.2, d: 1.1,
    levels: [{ pid: 'gift_set', y: 1.12, slots: 3 }, { pid: 'wine', y: 1.44, slots: 4 }, { pid: 'tea_set', y: 1.68, slots: 3 }] },

  // 2F 리빙·가전관 (북쪽 벽면 부스)
  { id: 'bo_maison', brand: 'maisonL', kind: 'living', x: -10.6, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'lamp', y: 0.95, slots: 3 }, { pid: 'candle', y: 1.65, slots: 4 }, { pid: 'diffuser', y: 2.35, slots: 4 }] },
  { id: 'bo_terra', brand: 'terra', kind: 'living', x: -7.2, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'vase', y: 0.95, slots: 3 }, { pid: 'throw', y: 1.65, slots: 4 }, { pid: 'rug', y: 2.35, slots: 3 }] },
  { id: 'bo_techno', brand: 'techno', kind: 'living', x: -3.8, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'tv', y: 1.42, slots: 2 }, { pid: 'purifier', y: 0.42, slots: 2 }] },
  { id: 'bo_fridge', brand: 'techno', kind: 'living', x: -0.4, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'fridge', y: 0.12, slots: 2 }] },
  { id: 'bo_washer', brand: 'techno', kind: 'living', x: 3.0, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'washer', y: 0.12, slots: 2 }] },
  { id: 'bo_form', brand: 'form', kind: 'living', x: 6.4, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'sofa', y: 1.02, slots: 2 }, { pid: 'dtable', y: 1.72, slots: 2 }, { pid: 'bedding', y: 2.42, slots: 3 }] },
  { id: 'bo_kitchen', brand: 'kitchen', kind: 'living', x: 9.8, z: -13.2, face: 'S', w: 3.2, d: 1.0,
    levels: [{ pid: 'pot_set', y: 0.98, slots: 3 }, { pid: 'tableware', y: 1.68, slots: 3 }] },
];
PRODUCTS.forEach((p) => {
  const b = BRAND_BY_ID[p.brand];
  p.zone = b.zone;
});

/* 2F 가구 · 휴게실 · 장식 */
export const DECOR = [
  { id: 'chandelier', name: '로비 샹들리에', price: 15000, kind: 'chandelier', zone: 'lobby', x: 0.6, z: 12.5, y: 3.3, desc: '황동 샹들리에 · 고급도 +2', prestige: 2 },
  { id: 'plant1', name: '대형 화분 (로비)', price: 4000, kind: 'plant', zone: 'lobby', x: 12.0, z: 14.0, y: 0, desc: '로비 대형 화분 · 고급도 +1', prestige: 1 },
  { id: 'plant2', name: '대형 화분 (코너)', price: 4000, kind: 'plant', zone: 'lobby', x: 11.4, z: 10.6, y: 0, desc: '코너 대형 화분 · 고급도 +1', prestige: 1 },
  { id: 'signboard', name: '안내 사인보드', price: 5000, kind: 'signboard', zone: 'lobby', x: 6.2, z: 13.9, y: 0, desc: '층별 안내 사인 · 고급도 +1', prestige: 1 },
  { id: 'mannequin1', name: '디스플레이 마네킹', price: 9000, kind: 'mannequin', zone: 'fashion', x: 6.7, z: 4.3, y: 0, desc: '패션관 마네킹 · 고급도 +2', prestige: 2, requires: 'fashion' },
  { id: 'mannequin2', name: '디스플레이 마네킹', price: 9000, kind: 'mannequin', zone: 'fashion', x: 1.6, z: 6.4, y: 0, desc: '패션관 마네킹 · 고급도 +2', prestige: 2, requires: 'fashion' },
  { id: 'plant3', name: '대형 화분 (2F)', price: 5000, kind: 'plant', zone: 'floor2', x: 11.2, z: -1.0, y: 4.0, desc: '2F 대형 화분 · 고급도 +1', prestige: 1, requires: 'floor2' },
];

export const CCTV_SPOTS = [
  { id: 'cctv1', zone: 'lobby', label: '로비', x: -2.4, z: 14.5, y: 3.5, yaw: 0.6 },
  { id: 'cctv2', zone: 'starter', label: '뷰티 코너', x: -3.8, z: 9.6, y: 3.5, yaw: -2.5 },
  { id: 'cctv3', zone: 'fashion', label: '패션관', x: 0.9, z: 9.5, y: 3.5, yaw: 2.6 },
  { id: 'cctv4', zone: 'food', label: '푸드코트', x: 2.2, z: -0.4, y: 3.6, yaw: 3.7 },
  { id: 'cctv5', zone: 'floor2', label: '2F 리빙관', x: 1.2, z: 1.0, y: 7.2, yaw: 3.7 },
];
export const CCTV_PRICE = 12000;

export const POPUPS = [
  { id: 'dessert', name: 'SUGAR & SALT', kor: '수제 디저트 팝업', deposit: 30000, days: 3, daily: 12000, bonus: 0.08, traffic: 0.22, pt: 1, color: '#c46a7a', desc: '마카롱 · 케이크 · 한정 디저트' },
  { id: 'goods', name: 'MOMO STORE', kor: '캐릭터 굿즈 팝업', deposit: 45000, days: 3, daily: 18000, bonus: 0.10, traffic: 0.34, pt: 1, color: '#d99a3a', desc: '인형 · 키링 · 문구' },
  { id: 'street', name: 'RAW SEOUL', kor: '스트릿 패션 팝업', deposit: 60000, days: 3, daily: 25000, bonus: 0.12, traffic: 0.45, pt: 2, color: '#3a4a6a', desc: '한정 드롭 · 후드 · 캡' },
  { id: 'flower', name: 'FLORA', kor: '플라워 마켓 팝업', deposit: 35000, days: 2, daily: 14000, bonus: 0.09, traffic: 0.26, pt: 1, color: '#5a8a4a', desc: '시즌 부케 · 프리저브드' },
];
export const POPUP_SPOT = { x: -5.2, z: 13.85, w: 2.9, d: 1.8 };

/* ---------- 상품 메시 ---------- */
const atlasCache = new Map();
function atlas(p) {
  if (!atlasCache.has(p.id)) atlasCache.set(p.id, productAtlas(p));
  return atlasCache.get(p.id);
}
const wrapCache = new Map();
function wrapTex(p) {
  if (!wrapCache.has(p.id)) wrapCache.set(p.id, textureFrom(wrapCanvas(p), { wrap: THREE.ClampToEdgeWrapping }));
  return wrapCache.get(p.id);
}
const matCache = new Map();
function plain(color, rough = 0.55, metal = 0.05) {
  const k = color + '|' + rough + '|' + metal;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal }));
  return matCache.get(k);
}
function labelMat(p, rough = 0.6) {
  const k = 'lbl:' + p.id + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ map: atlas(p), roughness: rough, metalness: 0.02, envMapIntensity: 0.8 }));
  return matCache.get(k);
}
function boxUV(geo) {
  const uv = geo.attributes.uv;
  const order = ['+x', '-x', '+y', '-y', '+z', '-z'];
  for (let f = 0; f < 6; f++) {
    const labelled = order[f] === '+z';
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      const u = uv.getX(idx), v = uv.getY(idx);
      uv.setXY(idx, labelled ? u : 0.5, labelled ? 0.18 + v * 0.78 : 0.1);
    }
  }
  uv.needsUpdate = true;
}
function tagPlane(name, price, w = 0.18, h = 0.07) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#fbf7ec'; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = '#c9a45c'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 88);
  x.fillStyle = '#2a2620'; x.font = '600 30px "Pretendard",sans-serif'; x.fillText(name, 14, 40);
  x.fillStyle = '#8a6a2a'; x.font = '600 26px "Times New Roman",serif'; x.fillText(price.toLocaleString() + '원', 14, 76);
  const t = textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide }));
}

export function buildItemMesh(p) {
  const root = new THREE.Group();
  root.userData.productId = p.id;
  root.name = 'item:' + p.id;
  const add = (m) => { m.castShadow = false; m.receiveShadow = false; root.add(m); return m; };
  const [w0, h0, d0] = p.size;

  switch (p.kind) {
    case 'smallbox': case 'wallet': {
      const g = new THREE.BoxGeometry(w0, h0, d0); boxUV(g);
      const m = add(new THREE.Mesh(g, labelMat(p, 0.5))); m.position.y = h0 / 2;
      break;
    }
    case 'tube': {
      const r = w0 / 2, h = h0;
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.96, h, 14), labelMat(p, 0.42)));
      body.position.y = h / 2;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.62, h * 0.14, 12), plain('#d9d2c4', 0.4)));
      cap.position.y = h + h * 0.02;
      break;
    }
    case 'flacon': {
      const r = w0 / 2, h = h0;
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h * 0.8, w0 * 0.8),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color), roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.72, envMapIntensity: 1.6 })));
      body.position.y = h * 0.4;
      const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.3, h * 0.1, 10), plain(p.accent, 0.4, 0.4)));
      neck.position.y = h * 0.84;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.34, h * 0.1, 10), plain('#8a6b33', 0.35, 0.6)));
      cap.position.y = h * 0.92;
      break;
    }
    case 'haircare': case 'bodymist': case 'wine': {
      const r = w0 / 2, h = h0;
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, h, 14), labelMat(p, 0.35)));
      body.position.y = h / 2;
      const shoulder = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, h * 0.12, 14), plain(shadeHex(p.color, 0.9), 0.35)));
      shoulder.position.y = h + h * 0.05;
      const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.4, h * 0.12, 10), plain(p.accent, 0.35)));
      neck.position.y = h + h * 0.15;
      if (p.kind === 'bodymist') {
        const pump = add(new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, h * 0.05, r * 0.9), plain('#2a2a2e', 0.4)));
        pump.position.set(r * 0.2, h + h * 0.24, 0);
      } else if (p.kind === 'wine') {
        add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, h * 0.22, 14), plain('#6a1f24', 0.5))).position.set(0, h * 0.42, 0);
      }
      break;
    }
    case 'makeup': {
      const g = new THREE.CylinderGeometry(w0 / 2, w0 / 2, h0, 18);
      const m = add(new THREE.Mesh(g, labelMat(p, 0.3))); m.position.y = h0 / 2;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2 * 1.02, w0 / 2 * 1.02, 0.008, 18), plain(p.accent, 0.25, 0.5)));
      lid.position.y = h0 + 0.004;
      break;
    }
    case 'lipstick': {
      const r = w0 / 2, h = h0;
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h * 0.7, 12), plain('#1f1f22', 0.3, 0.5)));
      base.position.y = h * 0.35;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, h * 0.36, 12), plain(p.color, 0.35)));
      cap.position.y = h * 0.9;
      break;
    }
    case 'bag': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.78, d0), plain(p.color, 0.55, 0.05)));
      body.position.y = h0 * 0.42;
      const handle = add(new THREE.Mesh(new THREE.TorusGeometry(w0 * 0.26, 0.011, 6, 16, Math.PI), plain('#3d2a18', 0.5)));
      handle.position.y = h0 * 0.8;
      const clasp = add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.028, 0.012), plain(p.accent, 0.3, 0.7)));
      clasp.position.set(0, h0 * 0.5, d0 / 2 + 0.008);
      break;
    }
    case 'fold': {
      for (let i = 0; i < 3; i++) {
        const m = add(new THREE.Mesh(new THREE.BoxGeometry(w0 - i * 0.012, h0 * 0.36, d0 - i * 0.01), plain(i % 2 ? p.color : shadeHex(p.color, 0.92), 0.85)));
        m.position.y = h0 * 0.18 + i * h0 * 0.32;
      }
      const band = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.98, h0 * 0.14, d0 * 1.01), plain(p.accent, 0.7)));
      band.position.y = h0 * 0.5;
      break;
    }
    case 'glasses': {
      const frame = plain(p.color, 0.35, 0.3);
      const lens = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 });
      for (const s of [-1, 1]) {
        const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 18), frame));
        rim.position.set(s * 0.036, 0.05, 0); rim.scale.set(1.2, 1, 1);
        const l = add(new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), lens));
        l.position.set(s * 0.036, 0.05, -0.002); l.scale.set(1.2, 1, 1);
      }
      const bridge = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, 0.005), frame)); bridge.position.y = 0.06;
      for (const s of [-1, 1]) {
        const temple = add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.005, 0.006), frame));
        temple.position.set(s * 0.095, 0.057, -0.03); temple.rotation.y = s * 0.35;
      }
      break;
    }
    case 'cup': {
      const r = w0 / 2, h = h0;
      const cup = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 0.78, h * 0.86, 16), labelMat(p, 0.45)));
      cup.position.y = h * 0.43;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, h * 0.09, 16), plain('#4a3524', 0.4)));
      lid.position.y = h * 0.9;
      const straw = add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, h * 0.34, 6), plain('#e8c98a', 0.5)));
      straw.position.set(0, h * 1.05, 0);
      break;
    }
    case 'pastry': {
      const sh = plain(p.color, 0.72), sh2 = plain(shadeHex(p.color, 1.12), 0.66);
      const arc = add(new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.026, 8, 16, Math.PI * 0.92), sh));
      arc.rotation.x = Math.PI / 2; arc.position.y = 0.045;
      const arc2 = add(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 16, Math.PI * 0.9), sh2));
      arc2.rotation.x = Math.PI / 2; arc2.position.y = 0.062;
      break;
    }
    case 'plate': {
      const r = w0 / 2;
      const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.86, 0.022, 22), plain('#f4efe2', 0.5)));
      plate.position.y = 0.011;
      const food = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.66, 0.036, 20), plain('#e0a34d', 0.6)));
      food.position.y = 0.036;
      const herb = add(new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), plain('#5c8f45', 0.7)));
      herb.position.set(0.02, 0.062, 0.01);
      break;
    }
    case 'cake': {
      const r = w0 / 2;
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h0 * 0.55, 20), plain('#f0dfc8', 0.7)));
      base.position.y = h0 * 0.275;
      const cream = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, h0 * 0.2, 20), plain('#fbf4ec', 0.6)));
      cream.position.y = h0 * 0.6;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const berry = add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), plain('#c4442f', 0.5)));
        berry.position.set(Math.cos(a) * r * 0.72, h0 * 0.72, Math.sin(a) * r * 0.72);
      }
      break;
    }
    case 'crate': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.7, d0), plain('#b08a5a', 0.85)));
      body.position.y = h0 * 0.35;
      const rim = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.02, h0 * 0.12, d0 * 1.02), plain('#8a6a40', 0.8)));
      rim.position.y = h0 * 0.72;
      const cols = ['#d94b3a', '#7fb24a', '#e8c25a'];
      for (let i = 0; i < 6; i++) {
        const f = add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), plain(cols[i % 3], 0.6)));
        f.position.set(-w0 * 0.3 + (i % 3) * w0 * 0.3, h0 * 0.78, -d0 * 0.2 + Math.floor(i / 3) * d0 * 0.35);
      }
      break;
    }
    case 'meat': {
      const tray = add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.016, d0), plain('#e8e8e4', 0.4)));
      tray.position.y = 0.008;
      const meat = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, 0.04, d0 * 0.78), plain('#8a2a2a', 0.55)));
      meat.position.y = 0.036;
      const fat = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, 0.012, d0 * 0.1), plain('#e8d6c0', 0.6)));
      fat.position.y = 0.06;
      break;
    }
    case 'gift': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.8, d0), plain(p.color, 0.7)));
      body.position.y = h0 * 0.4;
      add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.12, h0 * 0.82, d0 * 1.01), plain(p.accent, 0.4, 0.4))).position.y = h0 * 0.4;
      add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.01, h0 * 0.82, d0 * 0.12), plain(p.accent, 0.4, 0.4))).position.y = h0 * 0.4;
      const bow = add(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), plain(p.accent, 0.4, 0.4)));
      bow.rotation.x = Math.PI / 2; bow.position.y = h0 * 0.84;
      break;
    }
    case 'garment': {
      // 행거에 걸린 의상
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, w0 * 0.9, 8), plain('#9a9a9a', 0.3, 0.8)));
      pole.rotation.z = Math.PI / 2; pole.position.y = h0 * 0.98;
      const hook = add(new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 5, 10, Math.PI), plain('#9a9a9a', 0.3, 0.8)));
      hook.position.y = h0 * 1.02;
      const cloth = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.35, w0 * 0.46, h0 * 0.82, 12, 1, true), plain(p.color, 0.82)));
      cloth.material.side = THREE.DoubleSide; cloth.position.y = h0 * 0.52; cloth.scale.z = 0.42;
      const shoulder = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.78, h0 * 0.06, 0.03), plain(shadeHex(p.color, 0.9), 0.8)));
      shoulder.position.y = h0 * 0.92;
      break;
    }
    case 'shoe': {
      const sole = add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.016, d0), plain('#e8e4da', 0.5)));
      sole.position.y = 0.008;
      const upper = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.92, h0 * 0.7, d0 * 0.9), plain(p.color, 0.6, 0.05)));
      upper.position.y = h0 * 0.36;
      const toe = add(new THREE.Mesh(new THREE.SphereGeometry(d0 * 0.42, 10, 8), plain(p.color, 0.6)));
      toe.scale.set(1, 0.55, 1); toe.position.set(0, h0 * 0.2, d0 * 0.35);
      if (h0 > 0.11) {
        const heel = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, h0 * 0.5, 0.03), plain('#1f1f22', 0.4)));
        heel.position.set(0, h0 * 0.25, -d0 * 0.38);
      }
      break;
    }
    case 'jewel': {
      const bust = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.1, 12), plain('#e8e2d6', 0.5)));
      bust.position.y = 0.05;
      const neck = add(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 5, 16), plain('#c9a45c', 0.25, 0.9)));
      neck.rotation.x = Math.PI / 2; neck.position.y = 0.1;
      const pend = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.018), plain('#f0dda8', 0.2, 0.9)));
      pend.position.y = 0.07;
      break;
    }
    case 'diffuser': {
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2, w0 / 2 * 0.9, h0 * 0.6, 14), plain(p.color, 0.3)));
      body.position.y = h0 * 0.3;
      add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2 * 0.35, w0 / 2 * 0.35, h0 * 0.1, 10), plain(p.accent, 0.4))).position.y = h0 * 0.64;
      for (let i = 0; i < 5; i++) {
        const stick = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, h0 * 0.5, 4), plain('#c8b48a', 0.8)));
        const a = (i / 5) * Math.PI * 2;
        stick.position.set(Math.cos(a) * 0.01, h0 * 0.85, Math.sin(a) * 0.01);
        stick.rotation.set(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
      }
      break;
    }
    case 'rug': {
      const roll = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w0 * 0.9, 16), plain(p.color, 0.9)));
      roll.rotation.z = Math.PI / 2; roll.position.y = 0.06;
      const edge = add(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 5, 16), plain(p.accent, 0.85)));
      edge.position.set(w0 * 0.45, 0.06, 0);
      break;
    }
    case 'tv': {
      const frame = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain('#15171a', 0.35, 0.4)));
      frame.position.y = h0 / 2;
      const scr = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.94, h0 * 0.88), new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0x1a3a5a, emissiveIntensity: 0.5, roughness: 0.2 })));
      scr.position.set(0, h0 / 2, d0 / 2 + 0.002);
      const stand = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.12), plain('#2a2a2e', 0.4, 0.5)));
      stand.position.y = 0.02;
      break;
    }
    case 'fridge': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.4, 0.3)));
      body.position.y = h0 / 2;
      const line = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.98, 0.008, 0.008), plain('#8a8a86', 0.5)));
      line.position.set(0, h0 * 0.6, d0 / 2 + 0.004);
      for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.012, h0 * 0.18, 0.012), plain('#3a3a40', 0.4, 0.6))).position.set(s * 0.03, h0 * 0.72, d0 / 2 + 0.012);
      break;
    }
    case 'washer': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.4, 0.3)));
      body.position.y = h0 / 2;
      const door = add(new THREE.Mesh(new THREE.TorusGeometry(d0 * 0.28, 0.02, 8, 20), plain('#3a3a40', 0.3, 0.6)));
      door.position.set(0, h0 * 0.5, d0 / 2 + 0.005);
      const glass = add(new THREE.Mesh(new THREE.CircleGeometry(d0 * 0.26, 20), new THREE.MeshStandardMaterial({ color: 0x3a4a5a, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.8 })));
      glass.position.set(0, h0 * 0.5, d0 / 2 - 0.001);
      break;
    }
    case 'purifier': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.4, 0.2)));
      body.position.y = h0 / 2;
      const vent = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, h0 * 0.3, 0.006), plain('#9ab0c4', 0.6)));
      vent.position.set(0, h0 * 0.78, d0 / 2 + 0.003);
      break;
    }
    case 'sofa': {
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.3, d0), plain(p.color, 0.7)));
      base.position.y = h0 * 0.22;
      const back = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.5, d0 * 0.18), plain(p.color, 0.7)));
      back.position.set(0, h0 * 0.52, -d0 * 0.42);
      for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.1, h0 * 0.32, d0), plain(p.color, 0.7))).position.set(s * w0 * 0.45, h0 * 0.36, 0);
      break;
    }
    case 'dtable': {
      const top = add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.035, d0), plain(p.color, 0.5)));
      top.position.y = h0 * 0.9;
      for (const [dx, dz] of [[-0.22, -0.14], [0.22, -0.14], [-0.22, 0.14], [0.22, 0.14]]) {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.018, h0 * 0.9, 0.018), plain(p.accent, 0.6))).position.set(dx * w0 / 0.5 * 0.5, h0 * 0.45, dz * d0 / 0.3 * 0.5);
      }
      break;
    }
    case 'pot': {
      const pot = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.3, w0 * 0.27, h0 * 0.6, 16), plain(p.color, 0.25, 0.7)));
      pot.position.y = h0 * 0.3;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.31, w0 * 0.31, h0 * 0.06, 16), plain('#8a8a90', 0.25, 0.75)));
      lid.position.y = h0 * 0.63;
      const knob = add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), plain('#2a2a2e', 0.4)));
      knob.position.y = h0 * 0.68;
      break;
    }
    case 'tableware': {
      for (let i = 0; i < 4; i++) {
        const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.45 - i * 0.01, w0 * 0.4 - i * 0.01, 0.012, 20), plain('#f4f2ec', 0.35)));
        plate.position.y = 0.008 + i * 0.014;
      }
      break;
    }
    default: {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), labelMat(p, 0.6)));
      body.position.y = h0 / 2;
    }
  }
  return root;
}

function shadeHex(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const thumbCache = new Map();
export function productThumb(p) {
  if (!thumbCache.has(p.id)) thumbCache.set(p.id, productLabelCanvas(p).toDataURL('image/jpeg', 0.82));
  return thumbCache.get(p.id);
}

export const STAGE_LABEL = { starter: '1F 스타터', fashion: '1F 패션관', food: '1F 푸드코트', floor2: '2F 리빙관' };
export { L };
