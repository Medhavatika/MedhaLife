'use strict';

// The course catalog. moduleUrl and notesUrl are kept on the server: the
// public API leaves them out, and /go/:kind/:id hands them out only to
// signed-in users.
const COURSES = [
  {
    id: 'food-production-1',
    category: 'Food Production',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Food Production – ITI Grade 2 / Part 1',
    titleHi: 'खाद्य उत्पादन – ITI ग्रेड 2 / भाग 1',
    descEn: 'Food processing, kitchen hygiene, equipment and basic culinary science.',
    descHi: 'खाद्य प्रसंस्करण, रसोई स्वच्छता, उपकरण और बुनियादी पाक विज्ञान।',
    moduleUrl: 'https://food-production-for-iti-grade-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Food_Production_part%201.pdf',
    image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'food-production-2',
    category: 'Food Production',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Food Production – ITI Part 2',
    titleHi: 'खाद्य उत्पादन – ITI भाग 2',
    descEn: 'Advanced food preservation, nutrition science, baking techniques and professional kitchen management.',
    descHi: 'उन्नत खाद्य संरक्षण, पोषण विज्ञान, बेकिंग तकनीक और व्यावसायिक रसोई प्रबंधन।',
    moduleUrl: 'https://food-production-for-iti-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Food_Production_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1507048331197-7d4ac70811cf?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'diesel-mechanic-1',
    category: 'Diesel Mechanic',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Diesel Mechanic – ITI Part 1',
    titleHi: 'डीजल मैकेनिक – ITI भाग 1',
    descEn: 'Diesel engine principles, combustion cycles, engine components and workshop safety.',
    descHi: 'डीजल इंजन सिद्धांत, दहन चक्र, इंजन के पुर्जे और कार्यशाला सुरक्षा।',
    moduleUrl: 'https://diesel-mechanic-for-iti.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Diesel_Mechanic%20part%201.pdf',
    image: 'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'diesel-mechanic-2',
    category: 'Diesel Mechanic',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Diesel Mechanic – ITI Part 2',
    titleHi: 'डीजल मैकेनिक – ITI भाग 2',
    descEn: 'Fuel injection systems, turbochargers, cooling, lubrication and engine troubleshooting.',
    descHi: 'ईंधन इंजेक्शन सिस्टम, टर्बोचार्जर, कूलिंग, स्नेहन और इंजन समस्या निवारण।',
    moduleUrl: 'https://diesel-mechanic-for-iti-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Diesel_Mechanics_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1530046339160-ce3e530c7d2f?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'electrician-1',
    category: 'Electrician',
    part: '1',
    partLabelEn: 'Part 1',
    partLabelHi: 'भाग 1',
    titleEn: 'Electrician Skill Lab – ITI Part 1',
    titleHi: 'इलेक्ट्रीशियन स्किल लैब – ITI भाग 1',
    descEn: 'Electrical safety, circuit principles, wiring practices and basic electrical equipment.',
    descHi: 'विद्युत सुरक्षा, सर्किट सिद्धांत, वायरिंग अभ्यास और बुनियादी विद्युत उपकरण।',
    moduleUrl: 'https://electrician-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Electrician_part%201.pdf',
    image: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'electrician-2',
    category: 'Electrician',
    part: '2',
    partLabelEn: 'Part 2',
    partLabelHi: 'भाग 2',
    titleEn: 'Electrician Skill Lab – ITI Part 2',
    titleHi: 'इलेक्ट्रीशियन स्किल लैब – ITI भाग 2',
    descEn: 'Motor control, transformers, earthing systems and advanced electrical troubleshooting.',
    descHi: 'मोटर नियंत्रण, ट्रांसफार्मर, अर्थिंग सिस्टम और उन्नत विद्युत समस्या निवारण।',
    moduleUrl: 'https://electrician-part-2.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Electrician_part%202.pdf',
    image: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'fitter-1',
    category: 'Fitter',
    part: 'none',
    partLabelEn: 'Skill Lab',
    partLabelHi: 'स्किल लैब',
    titleEn: 'Fitter Skill Lab – ITI',
    titleHi: 'फिटर स्किल लैब – ITI',
    descEn: 'Precision measuring instruments, bench fitting, filing, marking and metal assembly.',
    descHi: 'सटीक माप उपकरण, बेंच फिटिंग, फाइलिंग, मार्किंग और धातु असेंबली।',
    moduleUrl: 'https://fitter-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Fitter_Workshop_Fundamentals.pdf',
    image: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'turner-1',
    category: 'Turner',
    part: 'none',
    partLabelEn: 'Skill Lab',
    partLabelHi: 'स्किल लैब',
    titleEn: 'Turner Skill Lab – ITI',
    titleHi: 'टर्नर स्किल लैब – ITI',
    descEn: 'Lathe machine operations, turning, facing, threading and precision cylindrical machining.',
    descHi: 'लेथ मशीन संचालन, टर्निंग, फेसिंग, थ्रेडिंग और सटीक बेलनाकार मशीनिंग।',
    moduleUrl: 'https://turner-skilllab.vercel.app',
    notesUrl: 'https://medhaskill.vercel.app/Lathe_Machining_Guide.pdf',
    image: 'https://images.unsplash.com/photo-1565043666747-69f6646db940?auto=format&fit=crop&w=800&q=80'
  }
];

const PUBLIC_COURSES = COURSES.map(({ moduleUrl, notesUrl, ...publicFields }) => ({
  ...publicFields,
  hasNotes: Boolean(notesUrl),
}));

const COURSE_IDS = COURSES.map((c) => c.id);

function listCourses(req, res) {
  res.json({ courses: PUBLIC_COURSES });
}

// GET /go/module/:id and /go/notes/:id. Only approved accounts get the
// link, and every open is recorded for the dashboards.
function createCourseLinkHandler(activity) {
  return function openCourseLink(req, res) {
    const { kind, id } = req.params;
    if (kind !== 'module' && kind !== 'notes') return res.status(404).send('Not found');

    if (!req.user) {
      return res.redirect(302, `/login.html?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (req.user.status !== 'approved') {
      // The dashboard explains who still has to approve them.
      return res.redirect(302, '/dashboard.html');
    }

    const course = COURSES.find((c) => c.id === id);
    const target = course && (kind === 'module' ? course.moduleUrl : course.notesUrl);
    if (!target) return res.status(404).send('Not found');

    activity.log(req.user.id, kind === 'module' ? 'module_open' : 'notes_open', course.id);
    res.set('Cache-Control', 'no-store');
    res.redirect(302, target);
  };
}

module.exports = { COURSE_IDS, listCourses, createCourseLinkHandler };
