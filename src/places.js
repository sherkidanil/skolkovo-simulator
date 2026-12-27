export const places = [
  { id: 'skoltech', pitch: .215, name: 'Сколтех', type: 'Университет', icon: 'school', address: 'Большой бульвар, 30, стр. 1',
    note: 'Главный вход в Восточное кольцо. Под корпусами есть проходы во дворы.' },
  { id: 'hypercube', pitch: .21, name: 'Гиперкуб', type: 'Архитектура', icon: 'cube', address: 'улица Малевича, 1',
    note: 'Компактный семиэтажный куб рядом с парком «Матрёшка».' },
  { id: 'matrex', pitch: .315, name: 'Matrex', type: 'Архитектура', icon: 'diamond', address: 'улица Блеза Паскаля, 2',
    words: 'матрешка матрёшка матрекс', note: 'Стеклянная пирамида со скруглённым атриумом в форме матрёшки.' },
  { id: 'technopark', pitch: .185, name: 'Технопарк', type: 'Технологии', icon: 'grid', address: 'Большой бульвар, 42',
    note: 'Главный вход между двумя стеклянными корпусами.' },
  { id: 'park', name: 'Центральный парк', type: 'Парк', icon: 'tree',
    note: 'Зелёные поляны, прогулочные дорожки и водоёмы в центре кампуса.' },
  { id: 'station', pitch: .14, name: 'Станция Сколково', type: 'МЦД-1', icon: 'train',
    words: 'инновационный центр электричка поезд мцд', note: 'Вход со стороны делового центра «Орбион».' },
  { id: 'gymnasium', pitch: .175, name: 'Международная гимназия Сколково', type: 'Образование', icon: 'school',
    address: 'улица Зворыкина, 4', words: 'школа гимназия ск' },
  { id: 'skolka', pitch: .113, name: 'Сколка', type: 'Школа', icon: 'school',
    address: 'Большой бульвар, 37', words: 'skolca школа' },
  { id: 'amalthea', pitch: .132, name: 'Амальтея', type: 'Деловой центр', icon: 'grid',
    address: 'Большой бульвар, 40', words: 'amalthea тц' },
  { id: 'orbion', pitch: .314, name: 'Орбион', type: 'Деловой центр', icon: 'cube',
    address: 'Западная улица, с180', words: 'orbion станция мцд' },
  { id: 'innovation', pitch: .34, name: 'ЖК Инновация', type: 'Жилой комплекс', icon: 'grid',
    address: 'бульвар Эйнштейна', words: 'инновация новоивановское' },
];

export const modes = {
  walk: 'Пешком', car: 'Машина', boat: 'Катер', skate: 'Коньки', fly: 'Полёт',
  roof: 'Крыша', wing: 'Параплан', shuttle: 'Шаттл', train: 'МЦД',
};

export const times = {
  dawn: ['Рассвет', '#eac4a3', '#ffc69f', 1.20, 0.18],
  day: ['День', '#cbd9d3', '#fff4d9', 2.25, 0.88],
  dusk: ['Закат', '#d7a99b', '#ffbe87', 4.8, 0.30],
  white: ['Светлая ночь', '#a9afc9', '#ffcdb5', 0.85, 0.16],
  night: ['Ночь', '#263849', '#95b7ff', 0.52, 0.19],
  autumn: ['Осень', '#ded4b7', '#ffe5af', 1.75, 0.62],
  winter: ['Зимний вечер', '#afaac0', '#ffd3c6', 1.15, 0.30],
  frost: ['Зимний день', '#c8dae5', '#e5f3ff', 2.2, 0.75],
};

export const weather = {
  clear: 'Ясно', cloud: 'Облачно', rain: 'Дождь', storm: 'Гроза',
  fog: 'Туман', snow: 'Снегопад', aurora: 'Северное сияние', flood: 'Наводнение',
};

export const discoveries = [
  { place: 'skoltech', title: 'Внутренние дворы', note: 'С высоты видно, как кольца кампуса огибают внутренние дворы.' },
  { place: 'hypercube', title: 'Куб у бульвара', note: 'С этой точки хорошо видны грани Гиперкуба и дорожки вокруг него.' },
  { place: 'matrex', title: 'Пирамида из стекла', note: 'В сумерках лучше всего читается силуэт Matrex.' },
  { place: 'park', title: 'Парк с воды', note: 'Пруд можно обойти по дорожкам или пересечь на виртуальном катере.' },
  { place: 'technopark', title: 'Сад Технопарка', note: 'Попробуйте прокатиться по бульвару от Технопарка к университету.' },
];

export const events = {
  nearby: 'Находка рядом', bridge: 'Подъём моста', sails: 'Паруса на пруду',
  fireworks: 'Салют', convoy: 'Кортеж',
};
