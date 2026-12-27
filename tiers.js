// Тарифы. Подписка даёт удобство, а не преимущество в батле: все модели и батлы доступны всем.
const TIERS = {
  free: { title: 'Free', practicePerDay: Number(process.env.FREE_PRACTICE_PER_DAY || 5), privateRooms: false, fullStats: false, archive: false },
  plus: { title: 'Plus', practicePerDay: Infinity, privateRooms: true, fullStats: true, archive: false },
  pro: { title: 'Pro', practicePerDay: Infinity, privateRooms: true, fullStats: true, archive: true },
};

const tierOf = (user) => TIERS[user?.tier] || TIERS.free;

// для клиента: что входит в тариф
const describe = (tier) => {
  const t = TIERS[tier] || TIERS.free;
  return {
    tier,
    title: t.title,
    practicePerDay: Number.isFinite(t.practicePerDay) ? t.practicePerDay : null,
    privateRooms: t.privateRooms,
    fullStats: t.fullStats,
    archive: t.archive,
  };
};

module.exports = { TIERS, tierOf, describe };
