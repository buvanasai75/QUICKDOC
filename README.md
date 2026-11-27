# QuickDoc – Healthcare Management Platform

QuickDoc is a healthcare web application designed to connect patients, doctors, hospitals, pharmacies and laboratory technicians through a unified platform.

It provides features for managing appointments, accessing healthcare services, communicating with doctors and tracking healthcare-related activities.

## Key Features

- **Patient Management:** Patient registration, login, family member management and medical records.
- **Doctor Portal:** Doctor profiles, appointment management, prescriptions and patient management.
- **Hospital Management:** Hospital listings and healthcare service management.
- **AI Healthcare Chatbot:** Chat-based healthcare assistance with nearby specialist discovery, language translation and text-to-speech support.
- **Lab Management:** Laboratory test ordering, technician assignment and result management.
- **Pharmacy Management:** Prescription orders and medicine delivery tracking.
- **Appointment Management:** Appointment booking, notifications and payment integration.
- **Health Tracking:** Health readings, medicine reminders and emergency SOS features.
- **Mobile Support:** Progressive Web App support and Android/iOS app integration using Capacitor.

## Technologies Used

| Component | Technologies |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Database | Supabase |
| AI Chatbot | Python, FastAPI |
| APIs & Integrations | Google Maps, Groq, Gemini, Razorpay, Twilio |
| Mobile Development | Capacitor |

## Project Structure

- `public/` – Frontend application
- `chatbot-backend/` – Python-based chatbot service
- `mobile/` – Mobile application configuration
- `server.js` – Express backend
- `.sql` files – Database setup, migrations and feature scripts

## Getting Started

1. Clone the repository.
2. Install the required Node.js dependencies.
3. Configure the environment variables using `.env.example`.
4. Set up the Supabase database using the provided SQL scripts.
5. Configure the Python chatbot dependencies.
6. Start the backend and chatbot services.

Refer to the project configuration files for detailed setup requirements.

## Project Objective

To provide an integrated digital healthcare platform that simplifies access to doctors, hospitals, laboratory services and pharmacy-related facilities.

---

**Note:** This project requires external service configuration and API credentials to run all features. Never commit private credentials or patient information.
