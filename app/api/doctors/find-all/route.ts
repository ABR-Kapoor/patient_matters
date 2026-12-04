import { NextRequest, NextResponse } from 'next/server';
import sql from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function parseCoord(value: string | null, min: number, max: number): number | null {
    if (!value) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl?.searchParams;
        const userLat = parseCoord(searchParams?.get('lat') ?? null, -90, 90);
        const userLng = parseCoord(searchParams?.get('lng') ?? null, -180, 180);
        const hasLocation = userLat !== null && userLng !== null;

        // Fetch doctors approved by an admin, with their user details.
        // Doctors still awaiting admin review (or explicitly rejected) must not be listed.
        const doctors = await sql`
            SELECT d.*, u.name, u.email, u.phone, u.profile_image_url
            FROM doctors d
            JOIN users u ON d.uid = u.uid
            WHERE COALESCE(d.is_verified, false) = true
                AND COALESCE(d.verification_rejected, false) = false
                AND COALESCE(u.is_active, false) = true
                AND u.role = 'doctor'
                AND u.name IS NOT NULL AND TRIM(u.name) <> ''
            ORDER BY d.created_at DESC
        `;

        const formattedDoctors = doctors.map((doc) => {
            let distanceKm: number | null = null;
            if (hasLocation && doc.latitude != null && doc.longitude != null) {
                const docLat = Number(doc.latitude);
                const docLng = Number(doc.longitude);
                if (Number.isFinite(docLat) && Number.isFinite(docLng)) {
                    distanceKm = Math.round(haversineKm(userLat, userLng, docLat, docLng) * 10) / 10;
                }
            }

            return {
                ...doc,
                distance_km: distanceKm,
                consultationFee: doc.consultation_fee,
                yearsOfExperience: doc.years_of_experience,
                verificationStatus: doc.is_verified ? 'verified' : 'pending',
                user: { name: doc.name, email: doc.email, phone: doc.phone, profileImageUrl: doc.profile_image_url },
            };
        });

        if (hasLocation) {
            formattedDoctors.sort((a, b) => {
                if (a.distance_km == null && b.distance_km == null) return 0;
                if (a.distance_km == null) return 1;
                if (b.distance_km == null) return -1;
                return a.distance_km - b.distance_km;
            });
        }

        const count = formattedDoctors.length;
        console.log(`[API] Found ${count} doctors${hasLocation ? ` (sorted by distance from ${userLat}, ${userLng})` : ''}`);

        return NextResponse.json({
            success: true,
            doctors: formattedDoctors,
            count,
            sortedByDistance: hasLocation,
        });
    } catch (error) {
        console.error('Find doctors error:', error);
        return NextResponse.json({ error: 'Failed to fetch doctors' }, { status: 500 });
    }
}
