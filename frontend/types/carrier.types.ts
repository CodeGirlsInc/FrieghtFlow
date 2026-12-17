export interface CarrierProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  createdAt: string;
  completedShipments: number;
  averageRating: number;
  certifications: string[];
  bio?: string;
}

export interface Review {
  id: string;
  rating: number;
  comment: string;
  reviewerName: string;
  createdAt: string;
}
