const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const pg = require('pg');
const bcrypt = require('bcryptjs');

require('dotenv').config();
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Seeding AgriSmart database...');

  // Clean existing data
  await prisma.$transaction([
    prisma.chatMessage.deleteMany(),
    prisma.alert.deleteMany(),
    prisma.diseaseDetection.deleteMany(),
    prisma.droneAnomaly.deleteMany(),
    prisma.droneFlight.deleteMany(),
    prisma.resourceUsage.deleteMany(),
    prisma.climateAlert.deleteMany(),
    prisma.weatherData.deleteMany(),
    prisma.cropPlan.deleteMany(),
    prisma.irrigationSchedule.deleteMany(),
    prisma.irrigationLog.deleteMany(),
    prisma.sensor.deleteMany(),
    prisma.irrigationZone.deleteMany(),
    prisma.field.deleteMany(),
    prisma.farm.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  // ── Users ─────────────────────────────────────────────────
  const password = await bcrypt.hash('password123', 12);

  const farmer = await prisma.user.create({
    data: {
      email: 'amir@agrismart.tn',
      password,
      firstName: 'Amir',
      lastName: 'Ben Ali',
      role: 'FARMER',
      phone: '+216 50 123 456',
      language: 'fr',
    },
  });

  const agronomist = await prisma.user.create({
    data: {
      email: 'rayen@agrismart.tn',
      password,
      firstName: 'Rayen',
      lastName: 'Neji',
      role: 'AGRONOMIST',
      phone: '+216 50 789 012',
      language: 'fr',
    },
  });

  // ── Farms ─────────────────────────────────────────────────
  const farm1 = await prisma.farm.create({
    data: {
      name: 'Ferme Oasis Tozeur',
      location: 'Tozeur, Tunisie',
      latitude: 33.9197,
      longitude: 8.1335,
      area: 45.5,
      userId: farmer.id,
    },
  });

  const farm2 = await prisma.farm.create({
    data: {
      name: 'Domaine Cap Bon',
      location: 'Nabeul, Cap Bon, Tunisie',
      latitude: 36.4513,
      longitude: 10.7357,
      area: 32.0,
      userId: farmer.id,
    },
  });

  // ── Fields ────────────────────────────────────────────────
  // Farm 1: Ferme Oasis Tozeur (center ~33.9197, 8.1335) — spread around it
  const fields = await Promise.all([
    prisma.field.create({
      data: {
        name: 'Parcelle Oliviers A', area: 12.0, soilType: 'Argilo-calcaire', cropType: 'Olive',
        ndvi: 0.72, ndwi: 0.45, status: 'ACTIVE', farmId: farm1.id,
        latitude: 33.9210, longitude: 8.1300, color: '#4ade80',
        polygon: [
          [33.9225, 8.1275], [33.9225, 8.1325], [33.9200, 8.1330],
          [33.9195, 8.1280], [33.9225, 8.1275],
        ],
      },
    }),
    prisma.field.create({
      data: {
        name: 'Parcelle Blé B', area: 15.0, soilType: 'Limoneux', cropType: 'Wheat',
        ndvi: 0.68, ndwi: 0.52, status: 'ACTIVE', farmId: farm1.id,
        latitude: 33.9185, longitude: 8.1340, color: '#facc15',
        polygon: [
          [33.9198, 8.1332], [33.9198, 8.1380], [33.9170, 8.1385],
          [33.9168, 8.1338], [33.9198, 8.1332],
        ],
      },
    }),
    prisma.field.create({
      data: {
        name: 'Parcelle Palmiers C', area: 18.5, soilType: 'Sableux', cropType: 'Date Palm',
        ndvi: 0.65, ndwi: 0.38, status: 'ACTIVE', farmId: farm1.id,
        latitude: 33.9170, longitude: 8.1280, color: '#f97316',
        polygon: [
          [33.9193, 8.1250], [33.9193, 8.1295], [33.9158, 8.1300],
          [33.9155, 8.1255], [33.9160, 8.1245], [33.9193, 8.1250],
        ],
      },
    }),
    // Farm 2: Domaine Cap Bon (center ~36.4513, 10.7357)
    prisma.field.create({
      data: {
        name: 'Parcelle Tomates D', area: 8.0, soilType: 'Argilo-limoneux', cropType: 'Tomato',
        ndvi: 0.78, ndwi: 0.55, status: 'ACTIVE', farmId: farm2.id,
        latitude: 36.4530, longitude: 10.7340, color: '#ef4444',
        polygon: [
          [36.4545, 10.7320], [36.4545, 10.7360], [36.4520, 10.7365],
          [36.4518, 10.7325], [36.4545, 10.7320],
        ],
      },
    }),
    prisma.field.create({
      data: {
        name: 'Parcelle Pommes de terre E', area: 10.0, soilType: 'Limoneux', cropType: 'Potato',
        ndvi: 0.71, ndwi: 0.48, status: 'ACTIVE', farmId: farm2.id,
        latitude: 36.4505, longitude: 10.7370, color: '#a78bfa',
        polygon: [
          [36.4518, 10.7362], [36.4518, 10.7405], [36.4492, 10.7410],
          [36.4490, 10.7368], [36.4518, 10.7362],
        ],
      },
    }),
    prisma.field.create({
      data: {
        name: 'Parcelle Agrumes F', area: 14.0, soilType: 'Argilo-sableux', cropType: 'Citrus',
        ndvi: 0.75, ndwi: 0.50, status: 'ACTIVE', farmId: farm2.id,
        latitude: 36.4520, longitude: 10.7310, color: '#06b6d4',
        polygon: [
          [36.4540, 10.7280], [36.4540, 10.7318], [36.4510, 10.7322],
          [36.4505, 10.7290], [36.4515, 10.7278], [36.4540, 10.7280],
        ],
      },
    }),
  ]);

  // ── Irrigation Zones ──────────────────────────────────────
  const zones = await Promise.all([
    prisma.irrigationZone.create({
      data: { name: 'Zone Oliviers Nord', area: 6.0, cropType: 'Olive', soilMoisture: 42, targetMoisture: 55, status: 'ACTIVE', isAutoMode: true, waterUsageToday: 1200, farmId: farm1.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Oliviers Sud', area: 6.0, cropType: 'Olive', soilMoisture: 58, targetMoisture: 55, status: 'IDLE', isAutoMode: true, waterUsageToday: 800, farmId: farm1.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Blé Central', area: 15.0, cropType: 'Wheat', soilMoisture: 35, targetMoisture: 60, status: 'SCHEDULED', isAutoMode: true, waterUsageToday: 2500, farmId: farm1.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Palmiers Dattiers', area: 18.5, cropType: 'Date Palm', soilMoisture: 28, targetMoisture: 50, status: 'ACTIVE', isAutoMode: false, waterUsageToday: 3200, farmId: farm1.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Tomates A', area: 4.0, cropType: 'Tomato', soilMoisture: 65, targetMoisture: 70, status: 'IDLE', isAutoMode: true, waterUsageToday: 600, farmId: farm2.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Tomates B', area: 4.0, cropType: 'Tomato', soilMoisture: 48, targetMoisture: 70, status: 'ACTIVE', isAutoMode: true, waterUsageToday: 950, farmId: farm2.id },
    }),
    prisma.irrigationZone.create({
      data: { name: 'Zone Agrumes', area: 14.0, cropType: 'Citrus', soilMoisture: 52, targetMoisture: 60, status: 'SCHEDULED', isAutoMode: true, waterUsageToday: 1800, farmId: farm2.id },
    }),
  ]);

  // ── Sensors ───────────────────────────────────────────────
  const sensorData = [
    { name: 'SM-OLV-001', type: 'SOIL_MOISTURE', value: 42, unit: '%', batteryLevel: 87, farmId: farm1.id, zoneId: zones[0].id },
    { name: 'SM-OLV-002', type: 'SOIL_MOISTURE', value: 58, unit: '%', batteryLevel: 92, farmId: farm1.id, zoneId: zones[1].id },
    { name: 'TMP-F1-001', type: 'TEMPERATURE', value: 28.5, unit: '°C', batteryLevel: 95, farmId: farm1.id },
    { name: 'HUM-F1-001', type: 'HUMIDITY', value: 45, unit: '%', batteryLevel: 78, farmId: farm1.id },
    { name: 'RAIN-F1-001', type: 'RAINFALL', value: 0, unit: 'mm', batteryLevel: 91, farmId: farm1.id },
    { name: 'WIND-F1-001', type: 'WIND_SPEED', value: 12.3, unit: 'km/h', batteryLevel: 88, farmId: farm1.id },
    { name: 'PH-F1-001', type: 'SOIL_PH', value: 7.2, unit: 'pH', batteryLevel: 82, farmId: farm1.id },
    { name: 'SM-BLE-001', type: 'SOIL_MOISTURE', value: 35, unit: '%', batteryLevel: 65, farmId: farm1.id, zoneId: zones[2].id },
    { name: 'SM-PLM-001', type: 'SOIL_MOISTURE', value: 28, unit: '%', batteryLevel: 73, farmId: farm1.id, zoneId: zones[3].id },
    { name: 'LGT-F1-001', type: 'LIGHT', value: 850, unit: 'lux', batteryLevel: 96, farmId: farm1.id },
    { name: 'SM-TOM-001', type: 'SOIL_MOISTURE', value: 65, unit: '%', batteryLevel: 90, farmId: farm2.id, zoneId: zones[4].id },
    { name: 'SM-TOM-002', type: 'SOIL_MOISTURE', value: 48, unit: '%', batteryLevel: 84, farmId: farm2.id, zoneId: zones[5].id },
    { name: 'TMP-F2-001', type: 'TEMPERATURE', value: 24.8, unit: '°C', batteryLevel: 93, farmId: farm2.id },
    { name: 'HUM-F2-001', type: 'HUMIDITY', value: 62, unit: '%', batteryLevel: 81, farmId: farm2.id },
    { name: 'SM-AGR-001', type: 'SOIL_MOISTURE', value: 52, unit: '%', batteryLevel: 77, farmId: farm2.id, zoneId: zones[6].id },
  ];
  await prisma.sensor.createMany({ data: sensorData });

  // ── Irrigation Logs ───────────────────────────────────────
  const now = new Date();
  const irrigationLogs = [];
  for (let i = 0; i < 30; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    for (const zone of zones) {
      irrigationLogs.push({
        zoneId: zone.id,
        duration: 30 + Math.floor(Math.random() * 60),
        waterUsed: 200 + Math.floor(Math.random() * 1800),
        startedAt: new Date(date.setHours(6, 0, 0)),
        endedAt: new Date(date.setHours(7, 0, 0)),
        triggeredBy: Math.random() > 0.3 ? 'AUTO' : 'MANUAL',
      });
    }
  }
  await prisma.irrigationLog.createMany({ data: irrigationLogs });

  // ── Irrigation Schedules ──────────────────────────────────
  await prisma.irrigationSchedule.createMany({
    data: [
      { zoneId: zones[0].id, startTime: '06:00', duration: 45, days: ['MON', 'WED', 'FRI'], isActive: true },
      { zoneId: zones[1].id, startTime: '06:30', duration: 40, days: ['TUE', 'THU', 'SAT'], isActive: true },
      { zoneId: zones[2].id, startTime: '05:30', duration: 60, days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], isActive: true },
      { zoneId: zones[3].id, startTime: '05:00', duration: 90, days: ['MON', 'WED', 'FRI', 'SUN'], isActive: true },
      { zoneId: zones[4].id, startTime: '07:00', duration: 30, days: ['MON', 'WED', 'FRI'], isActive: true },
      { zoneId: zones[5].id, startTime: '07:00', duration: 30, days: ['TUE', 'THU', 'SAT'], isActive: true },
      { zoneId: zones[6].id, startTime: '06:00', duration: 50, days: ['MON', 'WED', 'FRI'], isActive: false },
    ],
  });

  // ── Crop Plans ────────────────────────────────────────────
  await prisma.cropPlan.createMany({
    data: [
      { farmId: farm1.id, fieldId: fields[1].id, season: 'Printemps', year: 2026, cropType: 'Wheat', fieldArea: 15.0, expectedYield: 45.0, plantingDate: new Date('2026-03-01'), harvestDate: new Date('2026-07-15'), status: 'IN_PROGRESS', notes: 'Variété Karim, sol bien préparé' },
      { farmId: farm1.id, fieldId: fields[0].id, season: 'Annuel', year: 2026, cropType: 'Olive', fieldArea: 12.0, expectedYield: 8.5, status: 'IN_PROGRESS', notes: 'Variété Chemlali, taille effectuée en janvier' },
      { farmId: farm1.id, fieldId: fields[2].id, season: 'Annuel', year: 2026, cropType: 'Date Palm', fieldArea: 18.5, expectedYield: 12.0, status: 'IN_PROGRESS', notes: 'Variété Deglet Nour, pollinisation manuelle prévue en avril' },
      { farmId: farm2.id, fieldId: fields[3].id, season: 'Printemps', year: 2026, cropType: 'Tomato', fieldArea: 8.0, expectedYield: 60.0, plantingDate: new Date('2026-03-15'), harvestDate: new Date('2026-08-30'), status: 'PLANNED', notes: 'Variété Roma, prévoir tuteurage' },
      { farmId: farm2.id, fieldId: fields[4].id, season: 'Automne', year: 2026, cropType: 'Potato', fieldArea: 10.0, expectedYield: 35.0, plantingDate: new Date('2026-09-01'), harvestDate: new Date('2026-12-15'), status: 'PLANNED', notes: 'Variété Spunta, rotation après tomates' },
      { farmId: farm2.id, fieldId: fields[5].id, season: 'Annuel', year: 2026, cropType: 'Citrus', fieldArea: 14.0, expectedYield: 28.0, status: 'IN_PROGRESS', notes: 'Oranges Valencia et citrons, traitement hivernal effectué' },
      { farmId: farm1.id, fieldId: fields[1].id, season: 'Automne', year: 2025, cropType: 'Barley', fieldArea: 15.0, expectedYield: 38.0, plantingDate: new Date('2025-10-01'), harvestDate: new Date('2026-01-20'), status: 'COMPLETED', notes: 'Récolte terminée, rendement satisfaisant' },
    ],
  });

  // ── Weather Data ──────────────────────────────────────────
  const weatherRecords = [];
  for (let i = 13; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    for (const farm of [farm1, farm2]) {
      const baseTemp = farm.id === farm1.id ? 26 : 22;
      weatherRecords.push({
        farmId: farm.id,
        temperature: baseTemp + Math.random() * 8 - 4,
        humidity: 30 + Math.random() * 40,
        rainfall: Math.random() > 0.8 ? Math.random() * 15 : 0,
        windSpeed: 5 + Math.random() * 20,
        uvIndex: 5 + Math.random() * 6,
        condition: ['Sunny', 'Partly Cloudy', 'Cloudy', 'Sunny', 'Sunny', 'Partly Cloudy'][Math.floor(Math.random() * 6)],
        forecast: false,
        recordedAt: date,
      });
    }
  }

  // Forecast data
  for (let i = 1; i <= 10; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() + i);
    for (const farm of [farm1, farm2]) {
      const baseTemp = farm.id === farm1.id ? 26 : 22;
      weatherRecords.push({
        farmId: farm.id,
        temperature: baseTemp + Math.random() * 10 - 5,
        humidity: 25 + Math.random() * 45,
        rainfall: Math.random() > 0.7 ? Math.random() * 20 : 0,
        windSpeed: 5 + Math.random() * 25,
        uvIndex: 4 + Math.random() * 7,
        condition: ['Sunny', 'Partly Cloudy', 'Cloudy', 'Rainy', 'Sunny', 'Stormy'][Math.floor(Math.random() * 6)],
        forecast: true,
        recordedAt: date,
      });
    }
  }
  await prisma.weatherData.createMany({ data: weatherRecords });

  // ── Climate Alerts ────────────────────────────────────────
  await prisma.climateAlert.createMany({
    data: [
      { type: 'HEATWAVE', severity: 'HIGH', title: 'Vague de chaleur prévue', description: 'Températures supérieures à 42°C attendues dans le sud tunisien du 15 au 20 février. Risque de stress hydrique pour les cultures.', region: 'Tozeur', startDate: new Date('2026-02-15'), endDate: new Date('2026-02-20'), isActive: true },
      { type: 'DROUGHT', severity: 'MEDIUM', title: 'Risque de sécheresse modéré', description: 'Pas de précipitations significatives prévues pour les 3 prochaines semaines dans la région du Cap Bon.', region: 'Cap Bon', startDate: new Date('2026-02-10'), endDate: new Date('2026-03-05'), isActive: true },
      { type: 'WIND', severity: 'LOW', title: 'Vents forts attendus', description: 'Rafales de vent pouvant atteindre 60 km/h prévues pour le weekend.', region: 'Nabeul', startDate: new Date('2026-02-14'), endDate: new Date('2026-02-15'), isActive: true },
      { type: 'FROST', severity: 'CRITICAL', title: 'Gel nocturne prévu', description: 'Températures pouvant descendre à -2°C dans les zones d\'altitude. Protéger les jeunes plants d\'agrumes.', region: 'Nord Ouest', startDate: new Date('2026-02-12'), endDate: new Date('2026-02-13'), isActive: false },
    ],
  });

  // ── Drone Flights ─────────────────────────────────────────
  const flight1 = await prisma.droneFlight.create({
    data: { farmId: farm1.id, droneName: 'AgriDrone-X1', status: 'COMPLETED', startTime: new Date('2026-02-08T08:00:00'), endTime: new Date('2026-02-08T09:30:00'), altitude: 50, areaCovered: 45.5, batteryStart: 100, batteryEnd: 32 },
  });

  const flight2 = await prisma.droneFlight.create({
    data: { farmId: farm2.id, droneName: 'AgriDrone-X2', status: 'COMPLETED', startTime: new Date('2026-02-07T07:30:00'), endTime: new Date('2026-02-07T08:45:00'), altitude: 40, areaCovered: 32.0, batteryStart: 100, batteryEnd: 45 },
  });

  const flight3 = await prisma.droneFlight.create({
    data: { farmId: farm1.id, droneName: 'AgriDrone-X1', status: 'PLANNED', startTime: new Date('2026-02-12T08:00:00'), altitude: 60, areaCovered: null, batteryStart: null, batteryEnd: null },
  });

  const flight4 = await prisma.droneFlight.create({
    data: { farmId: farm2.id, droneName: 'AgriDrone-X2', status: 'PLANNED', startTime: new Date('2026-02-14T07:00:00'), altitude: 45, areaCovered: null, batteryStart: null, batteryEnd: null },
  });

  // ── Drone Anomalies ───────────────────────────────────────
  await prisma.droneAnomaly.createMany({
    data: [
      { flightId: flight1.id, type: 'WATER_STRESS', severity: 'HIGH', latitude: 33.9210, longitude: 8.1350, description: 'Zone de stress hydrique détectée dans la parcelle Palmiers C. NDVI anormalement bas (0.35).', detectedAt: new Date('2026-02-08T08:45:00') },
      { flightId: flight1.id, type: 'NUTRIENT_DEFICIENCY', severity: 'MEDIUM', latitude: 33.9185, longitude: 8.1320, description: 'Chlorose foliaire détectée dans la parcelle Blé B. Possible carence en azote.', detectedAt: new Date('2026-02-08T09:10:00') },
      { flightId: flight1.id, type: 'PEST_INFESTATION', severity: 'LOW', latitude: 33.9200, longitude: 8.1340, description: 'Traces mineures d\'insectes ravageurs sur quelques oliviers en bordure.', detectedAt: new Date('2026-02-08T09:25:00') },
      { flightId: flight2.id, type: 'DISEASE_SPOT', severity: 'HIGH', latitude: 36.4520, longitude: 10.7370, description: 'Taches foliaires suspectes détectées sur les plants de tomates. Possible mildiou.', detectedAt: new Date('2026-02-07T08:15:00') },
      { flightId: flight2.id, type: 'WEED_GROWTH', severity: 'MEDIUM', latitude: 36.4510, longitude: 10.7350, description: 'Prolifération de mauvaises herbes dans la parcelle de pommes de terre.', detectedAt: new Date('2026-02-07T08:30:00') },
      { flightId: flight2.id, type: 'SOIL_EROSION', severity: 'LOW', latitude: 36.4515, longitude: 10.7365, description: 'Légère érosion du sol détectée sur les bordures de la parcelle d\'agrumes.', detectedAt: new Date('2026-02-07T08:40:00') },
    ],
  });

  // ── Resource Usage ────────────────────────────────────────
  const resourceData = [
    { farmId: farm1.id, type: 'FERTILIZER', name: 'NPK 15-15-15', quantity: 200, unit: 'kg', costPerUnit: 1.8, totalCost: 360, appliedDate: new Date('2026-01-15'), notes: 'Application pré-plantation blé' },
    { farmId: farm1.id, type: 'FERTILIZER', name: 'Urée 46%', quantity: 150, unit: 'kg', costPerUnit: 2.1, totalCost: 315, appliedDate: new Date('2026-02-01'), notes: 'Couverture azotée blé' },
    { farmId: farm1.id, type: 'PESTICIDE', name: 'Bouillie bordelaise', quantity: 50, unit: 'L', costPerUnit: 8.5, totalCost: 425, appliedDate: new Date('2026-01-20'), notes: 'Traitement préventif oliviers' },
    { farmId: farm1.id, type: 'WATER', name: 'Irrigation', quantity: 45000, unit: 'L', costPerUnit: 0.003, totalCost: 135, appliedDate: new Date('2026-02-05'), notes: 'Consommation mensuelle janvier' },
    { farmId: farm1.id, type: 'FUEL', name: 'Gasoil tracteur', quantity: 120, unit: 'L', costPerUnit: 2.15, totalCost: 258, appliedDate: new Date('2026-01-25'), notes: 'Labour et préparation du sol' },
    { farmId: farm1.id, type: 'LABOR', name: 'Main d\'œuvre saisonnière', quantity: 10, unit: 'jours', costPerUnit: 35, totalCost: 350, appliedDate: new Date('2026-02-03'), notes: 'Taille des oliviers' },
    { farmId: farm2.id, type: 'SEED', name: 'Semences tomates Roma', quantity: 5, unit: 'kg', costPerUnit: 120, totalCost: 600, appliedDate: new Date('2026-02-08'), notes: 'Préparation pépinière' },
    { farmId: farm2.id, type: 'FERTILIZER', name: 'Compost organique', quantity: 500, unit: 'kg', costPerUnit: 0.8, totalCost: 400, appliedDate: new Date('2026-01-10'), notes: 'Amendement sol tomates' },
    { farmId: farm2.id, type: 'HERBICIDE', name: 'Glyphosate', quantity: 20, unit: 'L', costPerUnit: 12, totalCost: 240, appliedDate: new Date('2026-01-28'), notes: 'Désherbage parcelle pommes de terre' },
    { farmId: farm2.id, type: 'PESTICIDE', name: 'Huile de neem', quantity: 30, unit: 'L', costPerUnit: 15, totalCost: 450, appliedDate: new Date('2026-02-06'), notes: 'Traitement bio agrumes' },
    { farmId: farm2.id, type: 'EQUIPMENT', name: 'Réparation système goutte-à-goutte', quantity: 1, unit: 'unité', costPerUnit: 280, totalCost: 280, appliedDate: new Date('2026-01-18'), notes: 'Remplacement tuyaux zone tomates' },
    { farmId: farm2.id, type: 'WATER', name: 'Irrigation', quantity: 38000, unit: 'L', costPerUnit: 0.003, totalCost: 114, appliedDate: new Date('2026-02-05'), notes: 'Consommation mensuelle janvier' },
  ];
  await prisma.resourceUsage.createMany({ data: resourceData });

  // ── Disease Detections ────────────────────────────────────
  await prisma.diseaseDetection.createMany({
    data: [
      { userId: farmer.id, fieldId: fields[3].id, cropType: 'Tomato', diseaseName: 'Mildiou de la tomate', confidence: 87.5, severity: 'HIGH', description: 'Le mildiou est causé par Phytophthora infestans. Taches brunes sur les feuilles avec duvet blanc.', treatment: 'Fongicide à base de cuivre. Retirer les feuilles infectées.', isPrediction: true, detectedAt: new Date('2026-02-07') },
      { userId: farmer.id, fieldId: fields[0].id, cropType: 'Olive', diseaseName: 'Œil de paon', confidence: 89.1, severity: 'MEDIUM', description: 'Taches circulaires avec anneaux concentriques sur les feuilles d\'olivier.', treatment: 'Bouillie bordelaise. Tailler pour aérer.', isPrediction: true, detectedAt: new Date('2026-02-05') },
      { userId: farmer.id, fieldId: fields[1].id, cropType: 'Wheat', diseaseName: 'Rouille brune du blé', confidence: 92.3, severity: 'MEDIUM', description: 'Pustules orange-brun sur la face supérieure des feuilles.', treatment: 'Fongicide triazole. Variétés résistantes recommandées.', isPrediction: true, detectedAt: new Date('2026-02-03') },
      { userId: farmer.id, fieldId: fields[4].id, cropType: 'Potato', diseaseName: 'Alternariose', confidence: 85.7, severity: 'HIGH', description: 'Taches brunes concentriques, dessèchement prématuré possible.', treatment: 'Fongicide systémique. Rotation des cultures.', isPrediction: true, detectedAt: new Date('2026-01-28') },
    ],
  });

  // ── Alerts ────────────────────────────────────────────────
  await prisma.alert.createMany({
    data: [
      { userId: farmer.id, type: 'irrigation', title: 'Humidité critique Zone Palmiers', message: 'Le taux d\'humidité dans la Zone Palmiers Dattiers est descendu à 28%, bien en dessous du seuil de 50%. Irrigation automatique déclenchée.', isRead: false, priority: 'HIGH' },
      { userId: farmer.id, type: 'disease', title: 'Mildiou détecté sur tomates', message: 'Le système de détection a identifié du mildiou sur la Parcelle Tomates D avec une confiance de 87.5%. Intervention recommandée dans les 48h.', isRead: false, priority: 'HIGH' },
      { userId: farmer.id, type: 'weather', title: 'Vague de chaleur prévue', message: 'Températures supérieures à 42°C attendues à Tozeur du 15 au 20 février. Augmentez la fréquence d\'irrigation.', isRead: false, priority: 'HIGH' },
      { userId: farmer.id, type: 'drone', title: 'Vol drone terminé', message: 'Le vol AgriDrone-X1 sur Ferme Oasis Tozeur est terminé. 3 anomalies détectées dont 1 critique.', isRead: true, priority: 'MEDIUM' },
      { userId: farmer.id, type: 'sensor', title: 'Batterie capteur faible', message: 'Le capteur SM-BLE-001 a un niveau de batterie de 65%. Remplacement recommandé prochainement.', isRead: true, priority: 'LOW' },
      { userId: farmer.id, type: 'resource', title: 'Stock engrais bas', message: 'Le stock de NPK 15-15-15 est estimé insuffisant pour la prochaine application. Commander avant le 20 février.', isRead: false, priority: 'MEDIUM' },
      { userId: farmer.id, type: 'crop', title: 'Période de semis tomates', message: 'La fenêtre optimale de semis pour les tomates Roma dans la région de Nabeul commence le 15 mars. Préparez les pépinières.', isRead: true, priority: 'LOW' },
    ],
  });

  console.log('✅ Database seeded successfully!');
  console.log(`   📧 Login: amir@agrismart.tn / password123`);
  console.log(`   📧 Login: rayen@agrismart.tn / password123`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
