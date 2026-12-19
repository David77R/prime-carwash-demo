/* Shared client-side persistence & Miami Carwash seed store for Prime Mobile Detailing Demo */
(function (global) {
  const STORAGE_KEY = "prime_carwash_sistema_db_v2";

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function addDays(iso, offset) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + offset, 12, 0, 0));
    return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  }

  function formatMinutes(min) {
    const h24 = Math.floor(min / 60);
    const m = min % 60;
    const period = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${pad(m)} ${period}`;
  }

  function formatRange(startMin, durationMin) {
    return `${formatMinutes(startMin)} – ${formatMinutes(startMin + durationMin)}`;
  }

  function formatMoney(cents) {
    const val = (cents || 0) / 100;
    return val % 1 === 0 ? `$${val.toFixed(0)}` : `$${val.toFixed(2)}`;
  }

  const VEHICLE_SIZE_LABELS = {
    sedan: { es: "Sedán / coupé", en: "Sedan / Coupe" },
    suv: { es: "SUV", en: "SUV" },
    pickup: { es: "Pickup / truck", en: "Pickup / Truck" },
    van: { es: "Van / minivan", en: "Van / Minivan" },
    other: { es: "Otro", en: "Other" }
  };

  const DAMAGE_KINDS = {
    scratch: { label: "Rayón", en: "Scratch", color: "#d97706" },
    dent: { label: "Golpe o abolladura", en: "Dent", color: "#dc2626" },
    chip: { label: "Pintura saltada", en: "Paint chip", color: "#7c3aed" },
    glass: { label: "Vidrio rajado", en: "Glass crack", color: "#0284c7" },
    wheel: { label: "Rin o llanta", en: "Wheel / rim", color: "#475569" },
    stain: { label: "Mancha o daño interior", en: "Interior stain", color: "#a16207" },
    other: { label: "Otro", en: "Other", color: "#0f766e" }
  };

  const INSPECTION_ANGLES = [
    { key: "front", label: "Frente" },
    { key: "back", label: "Atrás" },
    { key: "left", label: "Lado del chofer" },
    { key: "right", label: "Lado del pasajero" },
    { key: "interior", label: "Interior" },
    { key: "dashboard", label: "Tablero y millaje" }
  ];

  const MIAMI_ADDRESS_SUGGESTIONS = [
    { line1: "1200 Brickell Bay Dr", city: "Miami", state: "FL", zip: "33131", lat: 25.7609, lng: -80.1904 },
    { line1: "901 Brickell Key Blvd", city: "Miami", state: "FL", zip: "33131", lat: 25.7676, lng: -80.1855 },
    { line1: "420 Alhambra Cir", city: "Coral Gables", state: "FL", zip: "33134", lat: 25.7504, lng: -80.2618 },
    { line1: "1680 Michigan Ave", city: "Miami Beach", state: "FL", zip: "33139", lat: 25.7912, lng: -80.1396 },
    { line1: "8400 NW 36th St", city: "Doral", state: "FL", zip: "33166", lat: 25.8091, lng: -80.3338 },
    { line1: "2550 NW 2nd Ave", city: "Miami", state: "FL", zip: "33127", lat: 25.8014, lng: -80.1992 },
    { line1: "3390 Mary St", city: "Coconut Grove", state: "FL", zip: "33133", lat: 25.7282, lng: -80.2419 },
    { line1: "19501 Biscayne Blvd", city: "Aventura", state: "FL", zip: "33180", lat: 25.9566, lng: -80.1418 },
    { line1: "8851 SW 107th Ave", city: "Kendall", state: "FL", zip: "33176", lat: 25.6865, lng: -80.3672 },
    { line1: "455 Grand Bay Dr", city: "Key Biscayne", state: "FL", zip: "33149", lat: 25.6914, lng: -80.1592 },
    { line1: "17749 Collins Ave", city: "Sunny Isles Beach", state: "FL", zip: "33160", lat: 25.9403, lng: -80.1208 },
    { line1: "11400 SW 67th Ave", city: "Pinecrest", state: "FL", zip: "33156", lat: 25.6648, lng: -80.3037 }
  ];

  const MIAMI_ZIP_COORDS = {
    "33131": [25.762, -80.191, "Brickell · Miami"],
    "33130": [25.767, -80.206, "Brickell · Miami"],
    "33129": [25.751, -80.204, "Brickell"],
    "33132": [25.782, -80.186, "Downtown Miami"],
    "33139": [25.783, -80.138, "Miami Beach"],
    "33140": [25.816, -80.129, "Miami Beach"],
    "33141": [25.855, -80.132, "North Beach"],
    "33134": [25.747, -80.268, "Coral Gables"],
    "33146": [25.717, -80.274, "Coral Gables"],
    "33133": [25.729, -80.241, "Coconut Grove"],
    "33127": [25.808, -80.201, "Wynwood"],
    "33137": [25.815, -80.189, "Design District"],
    "33166": [25.823, -80.319, "Doral"],
    "33178": [25.833, -80.392, "Doral"],
    "33172": [25.785, -80.372, "Doral"],
    "33180": [25.957, -80.139, "Aventura"],
    "33160": [25.94, -80.128, "Sunny Isles Beach"],
    "33149": [25.694, -80.163, "Key Biscayne"],
    "33156": [25.667, -80.308, "Pinecrest"],
    "33176": [25.679, -80.347, "Kendall"],
    "33186": [25.656, -80.404, "Kendall"],
    "33012": [25.866, -80.294, "Hialeah"]
  };

  function buildSeed() {
    const today = todayISO();
    const yesterday = addDays(today, -1);
    const tomorrow = addDays(today, 1);
    const plus2 = addDays(today, 2);
    const minus2 = addDays(today, -2);
    const minus3 = addDays(today, -3);

    return {
      version: 1,
      seededForDate: today,
      company: {
        id: "cmp-prime-miami",
        slug: "prime",
        name: "Prime Mobile Detailing",
        shortName: "Prime Detailing",
        initials: "PM",
        tagline: "Centro de operaciones · Miami, FL",
        headline: "Cada lavado, cada ruta y cada técnico móvil en un solo tablero.",
        phone: "(305) 555-0194",
        email: "info@primemobiledetailing.com",
        city: "Miami",
        state: "FL",
        center: { lat: 25.7617, lng: -80.1918 },
        hours: {
          0: null,
          1: [480, 1080],
          2: [480, 1080],
          3: [480, 1080],
          4: [480, 1080],
          5: [480, 1080],
          6: [540, 1020]
        },
        slotMinutes: 60
      },
      users: [
        {
          id: "usr-admin-1",
          email: "sofia@primemobiledetailing.com",
          password: "PrimeMiami2026",
          name: "Sofía Morales",
          initials: "SM",
          role: "admin",
          roleLabel: "Administradora General · Miami",
          unit: "Sede Brickell · Despacho Central"
        },
        {
          id: "usr-tech-1",
          email: "carlos@primemobiledetailing.com",
          password: "PrimeMiami2026",
          name: "Carlos Méndez",
          initials: "CM",
          role: "tecnico",
          techId: "tech-1",
          roleLabel: "Técnico Líder · Van Móvil #1",
          unit: "Ruta Brickell / Miami Beach / Key Biscayne"
        }
      ],
      services: [
        {
          id: "srv-basic",
          slug: "basic",
          name: "Basic Wash & Interior",
          shortName: "Basic",
          icon: "car",
          durationMin: 90,
          basePriceCents: 15000,
          sizePrices: { sedan: 15000, suv: 19000, pickup: 19000, van: 20000, other: 19000 },
          description: "Lavado a mano con shampoo pH neutro, limpieza de rines, brillo de llantas y aspirado interior de mantenimiento.",
          descriptionEn: "Hand wash with pH-neutral shampoo, wheel & tire shine, interior vacuuming and surface wipe-down.",
          active: true,
          checklist: [
            {
              title: "Lavado exterior",
              items: [
                "Lavado a mano con shampoo de pH neutro",
                "Limpieza de rines y aplicación de brillo en llantas",
                "Secado con toallas de microfibra",
                "Limpieza de marcos de puertas y cristales exteriores"
              ]
            },
            {
              title: "Limpieza interior",
              items: [
                "Aspirado de asientos, alfombras y pisos",
                "Limpieza superficial de tablero, consola y paneles",
                "Limpieza de cristales interiores y retiro de residuos"
              ]
            }
          ]
        },
        {
          id: "srv-premium",
          slug: "premium",
          name: "Premium Paint & Detail",
          shortName: "Premium",
          icon: "shield",
          durationMin: 135,
          basePriceCents: 22000,
          sizePrices: { sedan: 22000, suv: 26000, pickup: 26000, van: 27000, other: 26000 },
          description: "Prelavado con cañón de espuma activa, sellador de pintura (3–6 meses), rines a fondo, acondicionado de cuero y protección UV.",
          descriptionEn: "Foam cannon pre-wash, 3–6 month paint protection sealant, deep brake-dust wheel care, leather conditioning & UV protection.",
          active: true,
          checklist: [
            {
              title: "Exterior Premium",
              items: [
                "Prelavado con cañón de espuma activa",
                "Descontaminación de polvo de frenos en rines y rayos",
                "Sellador de pintura hidrofóbico (3 a 6 meses)",
                "Acondicionador UV en molduras y llantas"
              ]
            },
            {
              title: "Interior Profundo",
              items: [
                "Aspirado profundo entre asientos y cajuela",
                "Detallado con brochas en rejillas de A/C y portavasos",
                "Limpieza y acondicionado de asientos de cuero",
                "Protección UV en tablero y paneles + cristales sin marcas"
              ]
            }
          ]
        },
        {
          id: "srv-gold",
          slug: "gold",
          name: "Gold Full Steam Detail",
          shortName: "Gold",
          icon: "steam",
          durationMin: 240,
          basePriceCents: 36000,
          sizePrices: { sedan: 36000, suv: 40000, pickup: 40000, van: 42000, other: 40000 },
          description: "Detallado integral de exhibición con máquina de vapor profesional en tapicería, alfombras, ductos, tratamiento de manchas y cera premium.",
          descriptionEn: "Complete showroom detailing package with full interior professional steam shampoo extraction, stain treatment & premium wax sealant.",
          active: true,
          checklist: [
            {
              title: "Detallado Exterior Alta Gama",
              items: [
                "Espuma activa + lavado a dos cubetas anti-remolinos",
                "Detallado de rines, birlos, emblemas y uniones",
                "Aplicación de cera / sellador sintético de alto brillo",
                "Restauración UV de plásticos exteriores y marcos"
              ]
            },
            {
              title: "Interior Avanzado con Vapor",
              items: [
                "Aspirado integral de cabina, rieles y maletero",
                "Inyección y extracción a vapor en asientos y alfombras",
                "Sanitización a vapor de ductos de aire y consola",
                "Tratamiento focalizado de manchas + hidratación de cuero",
                "Inspección final de calidad de 20 puntos"
              ]
            }
          ]
        },
        {
          id: "srv-ceramic",
          slug: "ceramic",
          name: "Ceramic Coating & Polish",
          shortName: "Ceramic Pro",
          icon: "sparkle",
          durationMin: 300,
          basePriceCents: 58000,
          sizePrices: { sedan: 58000, suv: 65000, pickup: 65000, van: 68000, other: 65000 },
          description: "Descontaminación con clay bar, corrección de brillo de 1 paso y recubrimiento cerámico hidrofóbico por 2 años.",
          descriptionEn: "Clay bar paint decontamination, 1-step machine gloss enhancement and 2-year hydrophobic ceramic coating.",
          active: true,
          checklist: [
            {
              title: "Preparación y Corrección",
              items: [
                "Lavado descontaminante férrico + Clay Bar completa",
                "Pulido de corrección de brillo en 1 paso",
                "Desengrasado IPA de paneles"
              ]
            },
            {
              title: " Protección Cerámica",
              items: [
                "Aplicación de recubrimiento cerámico en carrocería",
                "Sellado hidrofóbico de parabrisas y rines",
                "Revisión con lámpara de inspección LED"
              ]
            }
          ]
        }
      ],
      technicians: [
        {
          id: "tech-1",
          name: "Carlos Méndez",
          unit: "Van Móvil #1 · Brickell / Beach",
          phone: "(305) 555-0141",
          email: "carlos@primemobiledetailing.com",
          color: "#0284c7",
          active: true
        },
        {
          id: "tech-2",
          name: "Luis Herrera",
          unit: "Van Móvil #2 · Gables / Kendall",
          phone: "(305) 555-0168",
          email: "luis@primemobiledetailing.com",
          color: "#0d9488",
          active: true
        },
        {
          id: "tech-3",
          name: "Andrés Silva",
          unit: "Van Móvil #3 · Doral / Aventura",
          phone: "(305) 555-0183",
          email: "andres@primemobiledetailing.com",
          color: "#4f46e5",
          active: true
        }
      ],
      agents: [
        { id: "ag-1", name: "Sofía Morales", role: "admin", email: "sofia@primemobiledetailing.com", phone: "(305) 555-0110", commissionPct: 0, active: true },
        { id: "ag-2", name: "Valeria Ríos", role: "agent", email: "valeria@primemobiledetailing.com", phone: "(305) 555-0124", commissionPct: 8, active: true }
      ],
      customers: [
        {
          id: "cust-1",
          code: "CLI-101",
          firstName: "Alejandro",
          lastName: "Gómez",
          phone: "3055550199",
          email: "agomez@brickellventures.com",
          notes: "Torre Brickell Bay, avisar en recepción para acceso al nivel P2 de visitantes.",
          addresses: [
            { id: "addr-1", label: "Casa Brickell", line1: "1200 Brickell Bay Dr", unit: "PH-4", city: "Miami", state: "FL", zip: "33131", lat: 25.7609, lng: -80.1904 }
          ],
          vehicles: [
            { id: "veh-1", make: "Porsche", model: "Cayenne", year: 2024, color: "Negro Jet", plate: "MIA-884", size: "suv", notes: "Rines satinados 21 pulgadas" },
            { id: "veh-2", make: "BMW", model: "M3 Competition", year: 2023, color: "Azul Marina", plate: "BKL-305", size: "sedan", notes: "Pintura con PPF frontal" }
          ]
        },
        {
          id: "cust-2",
          code: "CLI-102",
          firstName: "Camila",
          lastName: "Navarro",
          phone: "3055550234",
          email: "camila.navarro@gableslaw.com",
          notes: "Entrada amplia techada frente al jardín. Tiene mascota pequeña (revisar asiento trasero).",
          addresses: [
            { id: "addr-2", label: "Residencia Coral Gables", line1: "420 Alhambra Cir", unit: "", city: "Coral Gables", state: "FL", zip: "33134", lat: 25.7504, lng: -80.2618 }
          ],
          vehicles: [
            { id: "veh-3", make: "Mercedes-Benz", model: "GLE 350", year: 2024, color: "Blanco Polar", plate: "CGB-219", size: "suv", notes: "Tapicería cuero beige claro" }
          ]
        },
        {
          id: "cust-3",
          code: "CLI-103",
          firstName: "Daniel",
          lastName: "Restrepo",
          phone: "7865550318",
          email: "daniel@southbeachstudio.io",
          notes: "Estacionamiento privado detrás del edificio, código de portón #4580.",
          addresses: [
            { id: "addr-3", label: "South Beach", line1: "1680 Michigan Ave", unit: "Ste 204", city: "Miami Beach", state: "FL", zip: "33139", lat: 25.7912, lng: -80.1396 }
          ],
          vehicles: [
            { id: "veh-4", make: "Tesla", model: "Model S Plaid", year: 2025, color: "Plata Metálico", plate: "EVX-901", size: "sedan", notes: "Activar Car Wash Mode en pantalla" }
          ]
        },
        {
          id: "cust-4",
          code: "CLI-104",
          firstName: "Mariana",
          lastName: "Castellanos",
          phone: "3055550471",
          email: "mcastellanos@dorallogistics.com",
          notes: "Oficina empresarial en Doral, parqueadero visitante #12.",
          addresses: [
            { id: "addr-4", label: "Oficina Doral", line1: "8400 NW 36th St", unit: "Bldg B", city: "Doral", state: "FL", zip: "33166", lat: 25.8091, lng: -80.3338 }
          ],
          vehicles: [
            { id: "veh-5", make: "Ford", model: "F-150 Lariat", year: 2023, color: "Gris Carbono", plate: "DRL-450", size: "pickup", notes: "Lodo ligero en estribos" }
          ]
        },
        {
          id: "cust-5",
          code: "CLI-105",
          firstName: "Roberto",
          lastName: "Mendoza",
          phone: "7865550592",
          email: "roberto@wynwoodcreative.co",
          notes: "Patio lateral junto al mural azul, hay toma de corriente disponible si hace falta.",
          addresses: [
            { id: "addr-5", label: "Estudio Wynwood", line1: "2550 NW 2nd Ave", unit: "", city: "Miami", state: "FL", zip: "33127", lat: 25.8014, lng: -80.1992 }
          ],
          vehicles: [
            { id: "veh-6", make: "Audi", model: "Q7 Quattro", year: 2023, color: "Azul Navarra", plate: "WYN-712", size: "suv", notes: "" }
          ]
        },
        {
          id: "cust-6",
          code: "CLI-106",
          firstName: "Elena",
          lastName: "Domínguez",
          phone: "3055550644",
          email: "elena.dominguez@groveresidences.com",
          notes: "Cliente frecuente mensual.",
          addresses: [
            { id: "addr-6", label: "Casa Coconut Grove", line1: "3390 Mary St", unit: "", city: "Coconut Grove", state: "FL", zip: "33133", lat: 25.7282, lng: -80.2419 }
          ],
          vehicles: [
            { id: "veh-7", make: "Land Rover", model: "Range Rover Sport", year: 2024, color: "Blanco Perla", plate: "GRV-108", size: "suv", notes: "" }
          ]
        },
        {
          id: "cust-7",
          code: "CLI-107",
          firstName: "Javier",
          lastName: "Fuentes",
          phone: "3055550780",
          email: "jfuentes@aventuramallgroup.com",
          notes: "Driveway residencial con sombra.",
          addresses: [
            { id: "addr-7", label: "Aventura", line1: "19501 Biscayne Blvd", unit: "TH-8", city: "Aventura", state: "FL", zip: "33180", lat: 25.9566, lng: -80.1418 }
          ],
          vehicles: [
            { id: "veh-8", make: "Cadillac", model: "Escalade", year: 2024, color: "Negro Obsidiana", plate: "AVT-500", size: "suv", notes: "3 filas de asientos" }
          ]
        },
        {
          id: "cust-8",
          code: "CLI-108",
          firstName: "Patricia",
          lastName: "Vega",
          phone: "7865550815",
          email: "patricia.vega@familymiami.net",
          notes: "Manchas de jugo en segunda fila de asientos, pidió vapor profundo.",
          addresses: [
            { id: "addr-8", label: "Casa Kendall", line1: "8851 SW 107th Ave", unit: "", city: "Kendall", state: "FL", zip: "33176", lat: 25.6865, lng: -80.3672 }
          ],
          vehicles: [
            { id: "veh-9", make: "Honda", model: "Odyssey Elite", year: 2022, color: "Plata Lunar", plate: "KND-632", size: "van", notes: "Asientos de niños retirados" }
          ]
        }
      ],
      appointments: [
        {
          id: "apt-1001",
          code: "PMD-1041",
          date: today,
          startMin: 510, // 8:30 AM
          durationMin: 135,
          status: "completed",
          paid: true,
          paymentMethod: "Zelle",
          priceCents: 26000,
          customerId: "cust-1",
          addressId: "addr-1",
          vehicleId: "veh-1",
          serviceId: "srv-premium",
          technicianId: "tech-1",
          agentId: "ag-1",
          source: "online",
          notes: "Nivel P2 de visitantes. Cliente dejó llaves con concierge.",
          inspection: {
            marks: [
              { x: 78.5, y: 24.0, kind: "scratch", note: "Rayón superficial previo en guardafango delantero derecho (3 cm)" },
              { x: 82.0, y: 76.5, kind: "wheel", note: "Roce leve de acera en rin trasero derecho" }
            ],
            notes: "Interior en muy buen estado, polvo ligero de frenos en rines delanteros.",
            at: "9:05 AM",
            by: "Carlos Méndez"
          },
          photos: [
            { id: "ph-1", angle: "front", label: "Frente", url: "assets/reel/miami-foam-wash.webp", at: "8:38 AM" },
            { id: "ph-2", angle: "interior", label: "Interior", url: "assets/results/seat-light-after.webp", at: "10:25 AM" }
          ],
          checklistDone: {
            "Prelavado con cañón de espuma activa": { at: "8:50 AM", by: "Carlos Méndez" },
            "Descontaminación de polvo de frenos en rines y rayos": { at: "9:15 AM", by: "Carlos Méndez" },
            "Sellador de pintura hidrofóbico (3 a 6 meses)": { at: "9:45 AM", by: "Carlos Méndez" },
            "Acondicionador UV en molduras y llantas": { at: "10:00 AM", by: "Carlos Méndez" },
            "Aspirado profundo entre asientos y cajuela": { at: "10:12 AM", by: "Carlos Méndez" },
            "Detallado con brochas en rejillas de A/C y portavasos": { at: "10:22 AM", by: "Carlos Méndez" },
            "Limpieza y acondicionado de asientos de cuero": { at: "10:30 AM", by: "Carlos Méndez" },
            "Protección UV en tablero y paneles + cristales sin marcas": { at: "10:38 AM", by: "Carlos Méndez" }
          },
          history: [
            { at: "8:15 AM", text: "Carlos Méndez salió en ruta hacia Brickell" },
            { at: "8:35 AM", text: "Inspección inicial registrada (2 marcas previas)" },
            { at: "10:42 AM", text: "Servicio completado y cobrado ($260 · Zelle)" }
          ]
        },
        {
          id: "apt-1002",
          code: "PMD-1042",
          date: today,
          startMin: 690, // 11:30 AM
          durationMin: 135,
          status: "in_progress",
          paid: false,
          paymentMethod: "",
          priceCents: 22000,
          customerId: "cust-3",
          addressId: "addr-3",
          vehicleId: "veh-4",
          serviceId: "srv-premium",
          technicianId: "tech-1",
          agentId: "ag-2",
          source: "online",
          notes: "Código de portón #4580. Activar Car Wash Mode en pantalla del Tesla.",
          inspection: {
            marks: [
              { x: 22.0, y: 48.0, kind: "chip", note: "Pequeño picotazo de piedra en puerta del chofer" }
            ],
            notes: "Vehículo con arena ligera de playa en alfombras delanteras.",
            at: "11:36 AM",
            by: "Carlos Méndez"
          },
          photos: [
            { id: "ph-3", angle: "front", label: "Frente", url: "assets/reel/miami-gloss-finish.webp", at: "11:35 AM" }
          ],
          checklistDone: {
            "Prelavado con cañón de espuma activa": { at: "11:45 AM", by: "Carlos Méndez" },
            "Descontaminación de polvo de frenos en rines y rayos": { at: "12:05 PM", by: "Carlos Méndez" },
            "Sellador de pintura hidrofóbico (3 a 6 meses)": { at: "12:25 PM", by: "Carlos Méndez" }
          },
          history: [
            { at: "11:28 AM", text: "Carlos Méndez llegó a 1680 Michigan Ave, Miami Beach" },
            { at: "11:36 AM", text: "Hoja de trabajo abierta e inspección guardada" }
          ]
        },
        {
          id: "apt-1003",
          code: "PMD-1043",
          date: today,
          startMin: 900, // 3:00 PM
          durationMin: 90,
          status: "confirmed",
          paid: false,
          paymentMethod: "",
          priceCents: 15000,
          customerId: "cust-1",
          addressId: "addr-1",
          vehicleId: "veh-2",
          serviceId: "srv-basic",
          technicianId: "tech-1",
          agentId: "ag-1",
          source: "panel",
          notes: "Segundo vehículo del cliente (BMW M3 azul).",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Ayer 5:10 PM", text: "Cita confirmada por Sofía Morales" }]
        },
        {
          id: "apt-1004",
          code: "PMD-1044",
          date: today,
          startMin: 540, // 9:00 AM
          durationMin: 240,
          status: "completed",
          paid: false,
          paymentMethod: "",
          priceCents: 40000,
          customerId: "cust-2",
          addressId: "addr-2",
          vehicleId: "veh-3",
          serviceId: "srv-gold",
          technicianId: "tech-2",
          agentId: "ag-2",
          source: "online",
          notes: "Pelo de mascota en asiento trasero, aplicar vapor y extracción completa.",
          inspection: {
            marks: [
              { x: 52.0, y: 64.0, kind: "stain", note: "Mancha orgánica en asiento trasero central antes del vapor" }
            ],
            notes: "Cuero delantero hidratado, mancha trasera eliminada 100% con vapor.",
            at: "9:12 AM",
            by: "Luis Herrera"
          },
          photos: [
            { id: "ph-4", angle: "interior", label: "Interior", url: "assets/reel/miami-steam-interior.webp", at: "11:20 AM" }
          ],
          checklistDone: {
            "Espuma activa + lavado a dos cubetas anti-remolinos": { at: "9:35 AM", by: "Luis Herrera" },
            "Inyección y extracción a vapor en asientos y alfombras": { at: "11:15 AM", by: "Luis Herrera" },
            "Inspección final de calidad de 20 puntos": { at: "12:50 PM", by: "Luis Herrera" }
          },
          history: [
            { at: "12:55 PM", text: "Servicio completado por Luis Herrera · Pendiente link de pago" }
          ]
        },
        {
          id: "apt-1005",
          code: "PMD-1045",
          date: today,
          startMin: 840, // 2:00 PM
          durationMin: 240,
          status: "confirmed",
          paid: false,
          paymentMethod: "",
          priceCents: 42000,
          customerId: "cust-8",
          addressId: "addr-8",
          vehicleId: "veh-9",
          serviceId: "srv-gold",
          technicianId: "tech-2",
          agentId: "ag-2",
          source: "online",
          notes: "Manchas en segunda fila de Honda Odyssey.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Ayer 4:20 PM", text: "Reserva recibida desde la web y confirmada" }]
        },
        {
          id: "apt-1006",
          code: "PMD-1046",
          date: today,
          startMin: 570, // 9:30 AM
          durationMin: 135,
          status: "confirmed",
          paid: true,
          paymentMethod: "Tarjeta",
          priceCents: 26000,
          customerId: "cust-4",
          addressId: "addr-4",
          vehicleId: "veh-5",
          serviceId: "srv-premium",
          technicianId: "tech-3",
          agentId: "ag-1",
          source: "panel",
          notes: "Parqueadero visitante #12 en oficina de Doral.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Hoy 8:00 AM", text: "Ruta asignada a Andrés Silva (Van #3)" }]
        },
        {
          id: "apt-1007",
          code: "PMD-1047",
          date: today,
          startMin: 780, // 1:00 PM
          durationMin: 135,
          status: "pending",
          paid: false,
          paymentMethod: "",
          priceCents: 26000,
          customerId: "cust-5",
          addressId: "addr-5",
          vehicleId: "veh-6",
          serviceId: "srv-premium",
          technicianId: "tech-3",
          agentId: "ag-2",
          source: "online",
          notes: "Reserva web recién recibida · Confirmar acceso al patio lateral en Wynwood.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Hoy 8:42 AM", text: "Reserva en línea creada por el cliente" }]
        },
        {
          id: "apt-1008",
          code: "PMD-1048",
          date: today,
          startMin: 960, // 4:00 PM
          durationMin: 90,
          status: "pending",
          paid: false,
          paymentMethod: "",
          priceCents: 19000,
          customerId: "cust-7",
          addressId: "addr-7",
          vehicleId: "veh-8",
          serviceId: "srv-basic",
          technicianId: "tech-3",
          agentId: "ag-1",
          source: "online",
          notes: "Confirmar hora exacta en Aventura.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Hoy 9:10 AM", text: "Reserva en línea creada por el cliente" }]
        },
        // Yesterday & earlier this week (for 7-day chart & reports)
        {
          id: "apt-0998",
          code: "PMD-1038",
          date: yesterday,
          startMin: 540,
          durationMin: 240,
          status: "completed",
          paid: true,
          paymentMethod: "Tarjeta",
          priceCents: 40000,
          customerId: "cust-6",
          addressId: "addr-6",
          vehicleId: "veh-7",
          serviceId: "srv-gold",
          technicianId: "tech-2",
          agentId: "ag-1",
          source: "online",
          notes: "Detallado mensual en Coconut Grove.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        {
          id: "apt-0999",
          code: "PMD-1039",
          date: yesterday,
          startMin: 600,
          durationMin: 300,
          status: "completed",
          paid: true,
          paymentMethod: "Zelle",
          priceCents: 65000,
          customerId: "cust-7",
          addressId: "addr-7",
          vehicleId: "veh-8",
          serviceId: "srv-ceramic",
          technicianId: "tech-3",
          agentId: "ag-2",
          source: "panel",
          notes: "Ceramic Coating completo en Escalade.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        {
          id: "apt-0996",
          code: "PMD-1036",
          date: minus2,
          startMin: 540,
          durationMin: 135,
          status: "completed",
          paid: true,
          paymentMethod: "Tarjeta",
          priceCents: 26000,
          customerId: "cust-5",
          addressId: "addr-5",
          vehicleId: "veh-6",
          serviceId: "srv-premium",
          technicianId: "tech-1",
          agentId: "ag-2",
          source: "online",
          notes: "",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        {
          id: "apt-0995",
          code: "PMD-1035",
          date: minus3,
          startMin: 600,
          durationMin: 240,
          status: "completed",
          paid: true,
          paymentMethod: "Efectivo",
          priceCents: 36000,
          customerId: "cust-3",
          addressId: "addr-3",
          vehicleId: "veh-4",
          serviceId: "srv-gold",
          technicianId: "tech-1",
          agentId: "ag-1",
          source: "online",
          notes: "",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        // Tomorrow & +2 days
        {
          id: "apt-1009",
          code: "PMD-1049",
          date: tomorrow,
          startMin: 540,
          durationMin: 135,
          status: "confirmed",
          paid: false,
          paymentMethod: "",
          priceCents: 26000,
          customerId: "cust-6",
          addressId: "addr-6",
          vehicleId: "veh-7",
          serviceId: "srv-premium",
          technicianId: "tech-2",
          agentId: "ag-1",
          source: "online",
          notes: "Mantenimiento quincenal Coconut Grove.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        {
          id: "apt-1010",
          code: "PMD-1050",
          date: tomorrow,
          startMin: 660,
          durationMin: 240,
          status: "pending",
          paid: false,
          paymentMethod: "",
          priceCents: 40000,
          customerId: "cust-4",
          addressId: "addr-4",
          vehicleId: "veh-5",
          serviceId: "srv-gold",
          technicianId: "tech-3",
          agentId: "ag-2",
          source: "online",
          notes: "Por confirmar acceso a Doral.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        },
        {
          id: "apt-1011",
          code: "PMD-1051",
          date: plus2,
          startMin: 570,
          durationMin: 300,
          status: "confirmed",
          paid: false,
          paymentMethod: "",
          priceCents: 58000,
          customerId: "cust-1",
          addressId: "addr-1",
          vehicleId: "veh-2",
          serviceId: "srv-ceramic",
          technicianId: "tech-1",
          agentId: "ag-1",
          source: "panel",
          notes: "Recubrimiento cerámico para BMW M3.",
          inspection: null,
          photos: [],
          checklistDone: {},
          history: []
        }
      ],
      routeOrders: {
        [`${today}:tech-1`]: ["apt-1001", "apt-1002", "apt-1003"],
        [`${today}:tech-2`]: ["apt-1004", "apt-1005"],
        [`${today}:tech-3`]: ["apt-1006", "apt-1007", "apt-1008"]
      }
    };
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1 && Array.isArray(parsed.appointments)) {
          return parsed;
        }
      }
    } catch (e) {}
    const fresh = buildSeed();
    saveDB(fresh);
    return fresh;
  }

  function saveDB(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {}
    return db;
  }

  function resetDB() {
    const fresh = buildSeed();
    saveDB(fresh);
    return fresh;
  }

  function priceForSize(service, size) {
    if (!service) return 0;
    if (size && service.sizePrices && service.sizePrices[size] != null) {
      return service.sizePrices[size];
    }
    return service.basePriceCents;
  }

  function resolveCoords(zip, city) {
    if (zip && MIAMI_ZIP_COORDS[zip]) {
      return { lat: MIAMI_ZIP_COORDS[zip][0], lng: MIAMI_ZIP_COORDS[zip][1] };
    }
    const c = (city || "").toLowerCase();
    const match = MIAMI_ADDRESS_SUGGESTIONS.find((a) => a.city.toLowerCase() === c);
    if (match) {
      return {
        lat: match.lat + (Math.random() - 0.5) * 0.012,
        lng: match.lng + (Math.random() - 0.5) * 0.012
      };
    }
    return {
      lat: 25.7617 + (Math.random() - 0.5) * 0.04,
      lng: -80.1918 + (Math.random() - 0.5) * 0.04
    };
  }

  function availableSlots(db, date, durationMin) {
    const [y, m, d] = date.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
    const hours = db.company.hours[dow];
    if (!hours) return [];
    const [openMin, closeMin] = hours;
    const activeTechs = db.technicians.filter((t) => t.active);
    if (activeTechs.length === 0) return [];
    const dayAppts = db.appointments.filter((a) => a.date === date && a.status !== "cancelled");

    const slots = [];
    for (let start = openMin; start + Math.min(durationMin, 120) <= closeMin; start += 60) {
      const end = start + durationMin;
      // Available if at least ONE active technician has no overlap
      const freeTech = activeTechs.some((tech) => {
        const techAppts = dayAppts.filter((a) => a.technicianId === tech.id);
        return !techAppts.some((a) => start < a.startMin + a.durationMin && end > a.startMin);
      });
      if (freeTech) slots.push(start);
    }
    return slots;
  }

  function createPublicBooking(payload) {
    const db = loadDB();
    const service = db.services.find((s) => s.id === payload.serviceId || s.slug === payload.serviceId) || db.services[0];
    const size = payload.size || "sedan";
    const priceCents = priceForSize(service, size);
    const cleanPhone = String(payload.phone || "").replace(/\D/g, "") || "3055550100";

    let customer = db.customers.find((c) => c.phone.replace(/\D/g, "") === cleanPhone);
    const coords = payload.lat && payload.lng ? { lat: Number(payload.lat), lng: Number(payload.lng) } : resolveCoords(payload.zip, payload.city);

    const addrId = "addr-" + Date.now();
    const newAddr = {
      id: addrId,
      label: payload.city || "Miami",
      line1: payload.line1 || "Brickell Ave",
      unit: payload.unit || "",
      city: payload.city || "Miami",
      state: "FL",
      zip: payload.zip || "33131",
      lat: coords.lat,
      lng: coords.lng
    };

    const vehId = "veh-" + Date.now();
    const newVeh = {
      id: vehId,
      make: payload.make || "Vehículo",
      model: payload.model || "",
      year: payload.year ? Number(payload.year) : 2024,
      color: payload.color || "",
      plate: payload.plate || "",
      size: size,
      notes: ""
    };

    if (!customer) {
      customer = {
        id: "cust-" + Date.now(),
        code: "CLI-" + (101 + db.customers.length),
        firstName: payload.firstName || "Cliente",
        lastName: payload.lastName || "Miami",
        phone: cleanPhone,
        email: payload.email || "",
        notes: payload.notes || "",
        addresses: [newAddr],
        vehicles: [newVeh]
      };
      db.customers.unshift(customer);
    } else {
      customer.addresses.unshift(newAddr);
      customer.vehicles.unshift(newVeh);
    }

    // Pick a free technician for that slot
    const activeTechs = db.technicians.filter((t) => t.active);
    const dayAppts = db.appointments.filter((a) => a.date === payload.date && a.status !== "cancelled");
    const startMin = Number(payload.startMin);
    const endMin = startMin + service.durationMin;
    let chosenTech = activeTechs.find((tech) => {
      const techAppts = dayAppts.filter((a) => a.technicianId === tech.id);
      return !techAppts.some((a) => startMin < a.startMin + a.durationMin && endMin > a.startMin);
    }) || activeTechs[0];

    const nextNum = 1040 + db.appointments.length + 1;
    const code = `PMD-${nextNum}`;
    const appt = {
      id: "apt-" + Date.now(),
      code,
      date: payload.date,
      startMin,
      durationMin: service.durationMin,
      status: "pending",
      paid: false,
      paymentMethod: "",
      priceCents,
      customerId: customer.id,
      addressId: newAddr.id,
      vehicleId: newVeh.id,
      serviceId: service.id,
      technicianId: chosenTech.id,
      agentId: db.agents[0].id,
      source: "online",
      notes: payload.notes || "",
      inspection: null,
      photos: [],
      checklistDone: {},
      history: [{ at: "Ahora mismo", text: "Reserva en línea creada por el cliente en el sistema" }]
    };
    db.appointments.push(appt);
    saveDB(db);
    return { appointment: appt, service, customer, vehicle: newVeh, address: newAddr, technician: chosenTech };
  }

  global.PrimeDemoStore = {
    STORAGE_KEY,
    VEHICLE_SIZE_LABELS,
    DAMAGE_KINDS,
    INSPECTION_ANGLES,
    MIAMI_ADDRESS_SUGGESTIONS,
    MIAMI_ZIP_COORDS,
    todayISO,
    addDays,
    formatMinutes,
    formatRange,
    formatMoney,
    priceForSize,
    resolveCoords,
    loadDB,
    saveDB,
    resetDB,
    availableSlots,
    createPublicBooking
  };
})(window);
